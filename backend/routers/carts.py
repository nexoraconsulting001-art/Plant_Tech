"""Quotes (saved orders), one per customer: a worker can start Kavita's quote, bill Rahul meanwhile, and Kavita's
items are still there when anyone in the shop enters her number again. "Create order" bills it (the quote is then
emptied) and discarding removes it; one untouched for KEEP_DAYS (30, owner Dec 2026; 7 before) is dropped. New order
lists the open quotes, every customer's, newest first (GET /open; GET /today, today's only, stays for older apps).
POST /quote.html prints the quote on the phone as a QUOTATION (the app shares it as a PDF); a quote takes no stock.

A product line's unit is always the product's own (as on the bill), whatever the app sent: older apps send none,
and the owner may change a product's unit while an order waits. Loose lines keep the unit they were added with.

`saved_at` is a BSON date, so MongoDB's TTL index on it (migrations 0104, 1104) drops an order KEEP_DAYS after its last
save; the TTL monitor runs about once a minute, so reading an order also checks its age. `updated_at` stays an ISO
string, as the previous server version reads and writes it: a rollback runs that version on this data. Drop it
(read saved_at instead) a release after that version is gone. Orders saved by older versions get saved_at from
the same migration."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

import auth
import gst
import invoice_html
from common import IST, money, now_ist
from db import get_db
from fast_json import respond
from units import unit_of

router = APIRouter(prefix="/api/orders/cart", tags=["orders"])
KEEP_DAYS = 30
TODAY_MAX = 50  # drafts listed on New order by apps before quotes
OPEN_MAX = 200  # open quotes listed on New order
QUOTE_VALID_DAYS = 7  # printed on the quotation
CUSTOMER_FIELDS = {"_id": 0, "id": 1, "name": 1, "phone": 1, "purchase_count": 1, "last_purchase_at": 1}
MAX_QTY = 100_000
MAX_PRICE = 10_000_000  # a unit price; sales.py and purchases.py use the same caps


class CartLine(BaseModel):
    product_id: str = Field(min_length=1, max_length=64)  # "loose-…" = billed without stock
    name: str = Field(min_length=1, max_length=120)
    quantity: float = Field(gt=0, le=MAX_QTY, allow_inf_nan=False)
    price: float = Field(ge=0, le=MAX_PRICE, allow_inf_nan=False)  # the price for this order (may differ from the shop price)
    list_price: float | None = Field(None, ge=0, le=MAX_PRICE, allow_inf_nan=False)  # the shop price when it was added
    gst_percent: float = Field(0, ge=0, le=100, allow_inf_nan=False)
    image_path: str | None = Field(None, max_length=300)
    stock: float | None = Field(None, allow_inf_nan=False)
    unit: str | None = Field(None, max_length=12)  # the product's unit when it was added (none = pieces)
    discount: float = Field(0, ge=0, le=MAX_PRICE * 100, allow_inf_nan=False)  # rupees off the whole line


class CartIn(BaseModel):
    customer_id: str = Field(min_length=1, max_length=64)
    items: list[CartLine] = Field(default_factory=list, max_length=200)
    discount: float = Field(0, ge=0, le=MAX_PRICE * 100, allow_inf_nan=False)  # the order's, in rupees
    discount_percent: float | None = Field(None, ge=0, le=100, allow_inf_nan=False)  # the order's, in %: used before `discount`
    gst_removed: bool = False


def _when(value) -> datetime:
    """updated_at as an aware UTC datetime: an ISO string, or a BSON date (PyMongo returns it naive, in UTC) that
    an earlier build of this release wrote."""
    if isinstance(value, str):
        return datetime.fromisoformat(value)
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def clear(db, business_id: str, customer_id: str | None, session=None):
    if customer_id:
        await db.carts.delete_many({"business_id": business_id, "customer_id": customer_id}, session=session)


async def _product_units(db, business_id: str, product_ids: list[str]) -> dict[str, str]:
    """product id -> its unit now, for the product lines (not loose-…) of a saved order."""
    ids = list({pid for pid in product_ids if pid and not pid.startswith("loose-")})
    if not ids:
        return {}
    rows = await db.products.find({"business_id": business_id, "id": {"$in": ids}},
                                  {"_id": 0, "id": 1, "unit": 1}).to_list(len(ids))
    return {p["id"]: unit_of(p.get("unit")) for p in rows}


async def _own_customer(db, business_id: str, customer_id: str):
    if not await db.customers.find_one({"id": customer_id, "business_id": business_id}, {"_id": 1}):
        raise HTTPException(400, "Customer not found.")


@router.get("")
async def get_cart(customer_id: str = Query(min_length=1, max_length=64), user: dict = Depends(auth.require("sell"))):
    db = get_db()
    c = await db.carts.find_one({"business_id": user["business_id"], "customer_id": customer_id}, {"_id": 0})
    if not c:
        return respond(None)
    updated = _when(c["updated_at"])
    if updated < datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS):
        await clear(db, user["business_id"], customer_id)
        return respond(None)
    items = c.get("items", [])
    units = await _product_units(db, user["business_id"], [i.get("product_id") or "" for i in items])
    items = [{**i, "unit": units[i["product_id"]]} if i.get("product_id") in units else i for i in items]
    return respond({"items": items, "discount": c.get("discount", 0), "discount_percent": c.get("discount_percent"),
                    "gst_removed": c.get("gst_removed", False),
                    "updated_at": updated.isoformat()})


@router.get("/today")
async def today_drafts(user: dict = Depends(auth.require("sell"))):
    """The shop's orders saved since midnight in India and not billed or discarded, newest first: the customer
    (as customers/find gives it, so the app opens the order the usual way), how many lines, the total before GST
    changes (lines at their order price, less the discounts) and who saved it last. Erased customers are left out."""
    midnight = now_ist().replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)
    return respond(await _listed(get_db(), user["business_id"], {"saved_at": {"$gte": midnight}}, TODAY_MAX))


@router.get("/open")
async def open_quotes(user: dict = Depends(auth.require("sell"))):
    """Every open quote of the shop (not billed, discarded or expired), newest first, as /today gives them."""
    since = datetime.now(timezone.utc) - timedelta(days=KEEP_DAYS)
    return respond(await _listed(get_db(), user["business_id"], {"saved_at": {"$gte": since}}, OPEN_MAX))


def _line_total(i: dict) -> float:
    """A saved line's amount. A discount as big as the line (still being typed) doesn't count, as in the app."""
    gross = float(i.get("price") or 0) * float(i.get("quantity") or 0)
    off = float(i.get("discount") or 0)
    return gross - off if off < round(gross, 2) else gross


async def _listed(db, bid: str, when: dict, limit: int) -> list[dict]:
    carts = await (db.carts.find({"business_id": bid, **when},
                                 {"_id": 0, "customer_id": 1, "items": 1, "discount": 1, "discount_percent": 1,
                                  "updated_at": 1, "updated_by": 1})
                   .sort("saved_at", -1).limit(limit).to_list(limit))
    ids = [c["customer_id"] for c in carts]
    customers = {c["id"]: c for c in await db.customers.find(
        {"business_id": bid, "id": {"$in": ids}, "erased_at": None}, CUSTOMER_FIELDS).to_list(len(ids) or 1)}
    out = []
    for c in carts:
        customer = customers.get(c["customer_id"])
        items = c.get("items") or []
        if not customer or not items:
            continue
        gross = sum(_line_total(i) for i in items)
        off = gst.percent_of(gross, c["discount_percent"]) if c.get("discount_percent") else float(c.get("discount") or 0)
        out.append({"customer": customer, "lines": len(items), "total": round(max(0.0, gross - off), 2),
                    "updated_at": _when(c["updated_at"]).isoformat(),
                    "updated_by": (c.get("updated_by") or {}).get("name", "")})
    return out


@router.post("/quote.html", response_class=HTMLResponse)
async def quote_page(body: CartIn, user: dict = Depends(auth.require("sell"))):
    """The quote on the phone (as it is now, saved or not yet) as a QUOTATION page: prices as on the quote, GST as a
    bill would have it, valid for QUOTE_VALID_DAYS. The app prints it to a PDF and shares it."""
    from routers import sales  # sales imports this module
    from routers.products import context

    db = get_db()
    bid = user["business_id"]
    if not body.items:
        raise HTTPException(400, "This quote is empty.")
    sales.check_line_discounts(body.items)
    customer = await db.customers.find_one({"business_id": bid, "id": body.customer_id}, {"_id": 0})
    if not customer:
        raise HTTPException(400, "Customer not found.")
    c = {"items": [i.model_dump() for i in body.items], "discount": body.discount, "gst_removed": body.gst_removed,
         "updated_at": datetime.now(timezone.utc).isoformat()}
    cats, gst_registered = await context(db, bid)
    ids = [i["product_id"] for i in c["items"] if not i["product_id"].startswith("loose-")]
    products = {p["id"]: p for p in await db.products.find({"business_id": bid, "id": {"$in": ids}},
                                                          {"_id": 0}).to_list(len(ids) or 1)}
    biz = await db.businesses.find_one({"id": bid}, {"_id": 0}) or {}
    lines = []
    for i in c["items"]:
        p = products.get(i["product_id"])
        cat = cats.get(p.get("category_id")) if p else None
        rate = (cat or {}).get("gst_percent", 0) if gst_registered and not c.get("gst_removed") else 0
        lines.append({"product_id": p["id"] if p else None, "name": i["name"], "quantity": i["quantity"],
                      "unit": unit_of(p.get("unit")) if p else unit_of(i.get("unit")), "price": i["price"], "gst_percent": rate,
                      **({"discount": money(i["discount"])} if i["discount"] else {})})
    updated = _when(c["updated_at"])
    quote = {"items": lines, **sales.price_lines(lines, body.discount, percent=body.discount_percent),
             "invoice_number": f"Q-{updated.astimezone(IST):%d%m}-{customer.get('phone', '')[-4:]}", "created_at": updated.isoformat(),
             "customer_name": customer.get("name", ""), "customer_phone": customer.get("phone", ""),
             "customer_address": customer.get("address", ""), "gst_removed": bool(c.get("gst_removed"))}
    until = (updated + timedelta(days=QUOTE_VALID_DAYS)).isoformat()
    return HTMLResponse(invoice_html.render(quote, biz, public=False, logo_src=await sales._logo_src(biz), quote_until=until))


@router.put("")
async def save_cart(body: CartIn, user: dict = Depends(auth.require("sell"))):
    db = get_db()
    await _own_customer(db, user["business_id"], body.customer_id)
    if not body.items:
        await clear(db, user["business_id"], body.customer_id)
        return respond(None)
    units = await _product_units(db, user["business_id"], [i.product_id for i in body.items])
    for i in body.items:
        i.unit = units.get(i.product_id) or unit_of(i.unit)  # a deleted product keeps what the app sent
    now = datetime.now(timezone.utc)
    doc = {"business_id": user["business_id"], "customer_id": body.customer_id,
           "items": [i.model_dump() for i in body.items], "discount": body.discount,
           "discount_percent": body.discount_percent, "gst_removed": body.gst_removed,
           "updated_at": now.isoformat(), "saved_at": now, "updated_by": {"id": user["id"], "name": user.get("name", "")}}
    await db.carts.replace_one({"business_id": user["business_id"], "customer_id": body.customer_id}, doc, upsert=True)
    return respond({"items": doc["items"], "discount": body.discount, "discount_percent": body.discount_percent, "gst_removed": body.gst_removed,
                    "updated_at": now.isoformat()})


@router.delete("")
async def discard_cart(customer_id: str = Query(min_length=1, max_length=64), user: dict = Depends(auth.require("sell"))):
    await clear(get_db(), user["business_id"], customer_id)
    return {"ok": True}
