"""Credit (udhaar) and each customer's ledger (owner, Dec 2026).

Any customer may buy on credit, in full (payment method "Credit") or in part (Cash / UPI / Card with `paid_amount`
less than the bill: the rest is on credit). The customer's `outstanding` goes up by the credit part of a bill and
down by every payment, e.g. 3400 + a 470 credit bill = 3870, a 3000 payment = 870.

`customer_ledger` keeps one entry per change, newest first in the app, each with the balance after it:
- `opening`: what the customer owed before the shop used the app (owner; only before any other entry)
- `sale`: the credit part of a bill (+)
- `payment`: money received (-), with its method (Cash / UPI / Card) and an optional note
- `cancel` / `correct`: a cancelled or corrected bill takes its credit part back (-); a correction's new bill adds
  its own `sale` entry
Every entry is written in the same transaction as what caused it (the bill, its cancel or correction, the
payment), with the customer's `outstanding` ($inc), so the two never disagree. A cancel after a payment can leave
the balance below zero: the shop then owes the customer (shown as an advance).

Routes (prefix /api/customers): GET /outstanding (who owes, most first), GET /{id}/ledger (paged), POST
/{id}/payments (Idempotency-Key: a retried payment is recorded once; more than the customer owes is refused),
POST /{id}/opening-balance (owner).
"""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

import audit
import auth
import idempotency
from common import date_key, money, new_id, now_iso
from db import get_db, in_transaction
from errors import AppError

router = APIRouter(prefix="/api/customers", tags=["ledger"])

PAY_METHODS = ("Cash", "UPI", "Card")
EPS = 0.005  # half a paisa
MAX_AMOUNT = 100_000_000  # far above any nursery balance
PAGE = 50
OUTSTANDING_MAX = 500


class PaymentIn(BaseModel):
    amount: float = Field(gt=0, le=MAX_AMOUNT, allow_inf_nan=False)
    method: Literal["Cash", "UPI", "Card"] = "Cash"
    note: str = Field("", max_length=200)


class OpeningIn(BaseModel):
    amount: float = Field(ge=0, le=MAX_AMOUNT, allow_inf_nan=False)


def _by(user: dict) -> dict:
    return {"id": user["id"], "name": user.get("name", "")}


async def add_entry(db, session, user: dict, business_id: str, customer_id: str, kind: str, amount: float, *,
                    bill: dict | None = None, method: str = "", note: str = "", entry_id: str | None = None) -> dict:
    """Moves the customer's outstanding by `amount` (+ owes more, - owes less) and writes the entry, in `session`."""
    amount = money(amount)
    c = await db.customers.find_one_and_update({"id": customer_id, "business_id": business_id},
                                               {"$inc": {"outstanding": amount}}, projection={"_id": 0, "outstanding": 1},
                                               return_document=ReturnDocument.AFTER, session=session)
    if c is None:
        raise HTTPException(404, "Customer not found.")
    balance = money(c["outstanding"]) or 0.0
    if balance != c["outstanding"]:  # keep it on whole paise (floating point)
        await db.customers.update_one({"id": customer_id, "business_id": business_id},
                                      {"$set": {"outstanding": balance}}, session=session)
    entry = {"id": entry_id or new_id(), "business_id": business_id, "customer_id": customer_id, "type": kind, "amount": amount,
             "balance": balance, "date_key": date_key(), "created_at": now_iso(), "by": _by(user)}
    if bill:
        entry["bill"] = {"id": bill["id"], "invoice_number": bill["invoice_number"]}
    if method:
        entry["method"] = method
    if note:
        entry["note"] = note
    await db.customer_ledger.insert_one(entry, session=session)
    entry.pop("_id", None)
    return entry


async def _customer(db, user: dict, customer_id: str, session=None) -> dict:
    c = await db.customers.find_one({"id": customer_id, "business_id": user["business_id"]},
                                    {"_id": 0, "id": 1, "name": 1, "outstanding": 1, "erased_at": 1}, session=session)
    if not c:
        raise HTTPException(404, "Customer not found.")
    return c


@router.get("/outstanding")
async def outstanding(user: dict = Depends(auth.require("customers"))):
    """Customers who owe money, most first, and the total."""
    db = get_db()
    rows = await db.customers.find({"business_id": user["business_id"], "outstanding": {"$gt": EPS}},
                                   {"_id": 0, "id": 1, "name": 1, "phone": 1, "outstanding": 1, "last_purchase_at": 1}
                                   ).sort("outstanding", -1).limit(OUTSTANDING_MAX).to_list(OUTSTANDING_MAX)
    total = 0.0
    async for g in await db.customers.aggregate([
            {"$match": {"business_id": user["business_id"], "outstanding": {"$gt": EPS}}},
            {"$group": {"_id": None, "total": {"$sum": "$outstanding"}, "count": {"$sum": 1}}}]):
        total = g["total"]
    return {"total": money(total), "count": len(rows), "customers": rows}


@router.get("/{customer_id}/ledger")
async def ledger(customer_id: str, before: str = Query("", max_length=40), limit: int = Query(PAGE, ge=1, le=200),
                 user: dict = Depends(auth.require("customers"))):
    """{outstanding, entries (newest first), next}: pass `before` = next for the following page."""
    db = get_db()
    c = await _customer(db, user, customer_id)
    q = {"business_id": user["business_id"], "customer_id": customer_id}
    if before:
        q["created_at"] = {"$lt": before}
    rows = await db.customer_ledger.find(q, {"_id": 0, "business_id": 0}).sort("created_at", -1).limit(limit + 1).to_list(limit + 1)
    more = len(rows) > limit
    rows = rows[:limit]
    opening_open = not await db.customer_ledger.find_one(
        {"business_id": user["business_id"], "customer_id": customer_id, "type": {"$ne": "opening"}}, {"_id": 1})
    return {"outstanding": money(c.get("outstanding") or 0) or 0.0, "entries": rows,
            "next": rows[-1]["created_at"] if more else None, "opening_editable": opening_open}


@router.post("/{customer_id}/payments")
async def add_payment(customer_id: str, body: PaymentIn, response: Response,
                      user: dict = Depends(auth.require("customers")),
                      idempotency_key: str | None = idempotency.IdempotencyKey):
    """Money received from the customer. Returns {entry, outstanding}."""
    db = get_db()
    route = f"payment:{customer_id}"
    fp = idempotency.fingerprint(body)
    amount = money(body.amount)

    async def replay() -> dict | None:
        k = await idempotency.previous(db, user, idempotency_key, route)
        if not k:
            return None
        if idempotency.changed(k, fp):
            raise AppError(409, "This payment was already saved with another amount.", "idempotency_mismatch")
        entry = await db.customer_ledger.find_one({"business_id": user["business_id"], "id": k["entry_id"]},
                                                  {"_id": 0, "business_id": 0})
        if not entry:
            raise idempotency.conflict()
        c = await _customer(db, user, customer_id)
        response.headers["Idempotent-Replayed"] = "true"
        return {"entry": entry, "outstanding": money(c.get("outstanding") or 0) or 0.0}

    if done := await replay():
        return done
    c = await _customer(db, user, customer_id)
    if c.get("erased_at"):
        raise HTTPException(400, "This customer's details have been erased.")
    entry_id = new_id()

    async def pay(session):
        now = await _customer(db, user, customer_id, session)
        owes = money(now.get("outstanding") or 0)
        if amount > owes + EPS:
            raise AppError(400, "This is more than {{name}} owes ({{owes}}).", "payment_too_much",
                           name=now["name"], owes=f"₹{owes:.2f}".removesuffix(".00"))
        entry = await add_entry(db, session, user, user["business_id"], customer_id, "payment", -amount,
                                method=body.method, note=body.note.strip(), entry_id=entry_id)
        await audit.log(db, user, "customer.payment", {"type": "customer", "id": customer_id},
                        {"amount": amount, "method": body.method}, session=session)
        return entry

    try:
        entry = await in_transaction(idempotency.keyed(db, user, idempotency_key, route, entry_id, fp, pay,
                                                       id_field="entry_id"), db)
    except DuplicateKeyError as e:
        if idempotency.is_key_clash(e) and (done := await replay()):
            return done
        raise
    entry.pop("business_id", None)
    return {"entry": entry, "outstanding": entry["balance"]}


@router.post("/{customer_id}/opening-balance")
async def opening_balance(customer_id: str, body: OpeningIn, owner: dict = Depends(auth.require("owner"))):
    """What the customer owed before the app (owner). Set or changed only while the ledger has nothing else."""
    db = get_db()
    bid = owner["business_id"]
    amount = money(body.amount)

    async def save(session):
        await _customer(db, owner, customer_id, session)
        q = {"business_id": bid, "customer_id": customer_id}
        if await db.customer_ledger.find_one({**q, "type": {"$ne": "opening"}}, {"_id": 1}, session=session):
            raise AppError(400, "The opening balance can be set only before the first credit bill or payment.",
                           "opening_locked")
        old = await db.customer_ledger.find_one({**q, "type": "opening"}, {"_id": 0}, session=session)
        if old:
            await db.customer_ledger.update_one({**q, "id": old["id"]}, {"$set": {
                "amount": amount, "balance": amount, "updated_at": now_iso(), "by": _by(owner)}}, session=session)
            await db.customers.update_one({"id": customer_id, "business_id": bid}, {"$set": {"outstanding": amount}},
                                          session=session)
        elif amount:
            await add_entry(db, session, owner, bid, customer_id, "opening", amount)
        await audit.log(db, owner, "customer.opening_balance", {"type": "customer", "id": customer_id},
                        {"amount": amount}, session=session)
        return amount

    outstanding_now = await in_transaction(save, db)
    return {"outstanding": outstanding_now}


async def payments_received(db, business_id: str, first: str, last: str) -> dict:
    """Payments from customers on days first..last (date keys): {total, by_method}."""
    by_method = {m: 0.0 for m in PAY_METHODS}
    async for g in await db.customer_ledger.aggregate([
            {"$match": {"business_id": business_id, "type": "payment", "date_key": {"$gte": first, "$lte": last}}},
            {"$group": {"_id": "$method", "amount": {"$sum": "$amount"}}}]):
        by_method[g["_id"] or "Cash"] = money(by_method.get(g["_id"] or "Cash", 0) - g["amount"])
    return {"total": money(sum(by_method.values())), "by_method": by_method}
