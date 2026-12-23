"""App overview for app admins (is_admin, `python -m manage_users admin grant <phone>`): how the app is used.

GET /api/admin/overview: every shop's bills and sales, the last 30 days by day, orders, quotes, supplier bills,
AI scans, and the shops that need a look (no bill for ATTENTION_DAYS, or none yet). GET /api/admin/shops/{id}: one
shop, with its owner's name and phone (the owner asked for them, 6 Dec 2026, to call a quiet shop).
Counts and totals only: no customer names or phone numbers leave here. Days are India days (`date_key`), "week" is
the last 7 days with today and "month" the last 30. A bill counts unless it was cancelled (sales.LIVE).
Demo shops (`demo: true`, demo_data.py) are in shop_list with their own numbers, but in no total, count or chart: their
bills are made up and refreshed daily (owner, 23 Dec 2026).
"""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException

import auth
import rollups
from common import date_key, now_ist
from db import get_db

router = APIRouter(prefix="/api/admin", tags=["admin"])

DAYS = 30
ATTENTION_DAYS = 7  # a shop with no bill for this long needs a look
SHOPS_MAX = 2000
QUOTE_DAYS = 30  # carts.KEEP_DAYS: older quotes are dropped


def _day(offset: int) -> str:
    return date_key(now_ist() - timedelta(days=offset))


def _days_since(day: str, today: str) -> int:
    return (datetime.strptime(today, "%Y-%m-%d") - datetime.strptime(day, "%Y-%m-%d")).days


def _month_start() -> datetime:
    """The first moment of this calendar month in India, as UTC (ai_calls.at is a BSON date)."""
    now = now_ist()
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


async def _bills_by_shop_and_day(db, since: str, business_id: str | None = None) -> list[dict]:
    """[{business_id, day, bills, sales, cancelled}] from `since` (a date_key) to today."""
    match: dict = {"date_key": {"$gte": since}}
    if business_id:
        match["business_id"] = business_id
    cursor = await rollups.aggregate(db.invoices, [
        {"$match": match},
        {"$group": {
            "_id": {"b": "$business_id", "d": "$date_key"},
            "bills": {"$sum": {"$cond": [{"$eq": ["$status", "Cancelled"]}, 0, 1]}},
            "cancelled": {"$sum": {"$cond": [{"$eq": ["$status", "Cancelled"]}, 1, 0]}},
            "sales": {"$sum": {"$cond": [{"$eq": ["$status", "Cancelled"]}, 0, "$grand_total"]}},
        }},
    ])
    rows = [r async for r in cursor]
    return [{"business_id": r["_id"]["b"], "day": r["_id"]["d"], "bills": r["bills"],
             "cancelled": r["cancelled"], "sales": r["sales"] or 0} for r in rows]


async def _last_bill_day(db, business_id: str) -> str | None:
    """The India day of the shop's latest bill, or None (index business_id, date_key, created_at)."""
    doc = await db.invoices.find_one({"business_id": business_id, "status": {"$ne": "Cancelled"}},
                                     {"_id": 0, "date_key": 1}, sort=[("business_id", 1), ("date_key", -1)])
    return doc["date_key"] if doc else None


def _series(rows: list[dict], start: str) -> list[dict]:
    """One entry per day from start to today, oldest first, days without bills included."""
    by_day: dict[str, dict] = {}
    for r in rows:
        d = by_day.setdefault(r["day"], {"bills": 0, "sales": 0.0})
        d["bills"] += r["bills"]
        d["sales"] += r["sales"]
    days = [_day(i) for i in range(DAYS - 1, -1, -1)]
    return [{"date": d, **{k: (round(v, 2) if k == "sales" else v)
                           for k, v in by_day.get(d, {"bills": 0, "sales": 0.0}).items()}} for d in days if d >= start]


def _sum(rows: list[dict], since: str, until: str | None = None) -> dict:
    sel = [r for r in rows if r["day"] >= since and (until is None or r["day"] <= until)]
    return {"bills": sum(r["bills"] for r in sel), "sales": round(sum(r["sales"] for r in sel), 2),
            "cancelled": sum(r["cancelled"] for r in sel)}


@router.get("/overview")
async def overview(admin: dict = Depends(auth.require("admin"))):
    db = get_db()
    today, week, month = _day(0), _day(6), _day(DAYS - 1)
    rows = await _bills_by_shop_and_day(db, month)  # 30 days, which holds this week and the week before
    shops = await db.businesses.find({}, {"_id": 0, "id": 1, "name": 1, "created_at": 1, "demo": 1, "deletion": 1}) \
        .sort("created_at", -1).to_list(SHOPS_MAX)

    demo = {s["id"] for s in shops if s.get("demo")}
    not_demo = {"business_id": {"$nin": sorted(demo)}}

    by_shop: dict[str, list[dict]] = {}
    for r in rows:
        by_shop.setdefault(r["business_id"], []).append(r)

    listed, attention = [], []
    for s in shops:
        own = by_shop.get(s["id"], [])
        last = max((r["day"] for r in own if r["bills"]), default=None) or await _last_bill_day(db, s["id"])
        joined = (s.get("created_at") or "")[:10]
        item = {
            "id": s["id"], "name": s.get("name") or "", "joined": joined, "demo": bool(s.get("demo")),
            "closing": bool(s.get("deletion")), "last_bill_day": last,
            "days_quiet": _days_since(last, today) if last else None,
            "bills_7d": _sum(own, week)["bills"], "bills_30d": _sum(own, month)["bills"],
            "sales_30d": _sum(own, month)["sales"],
        }
        listed.append(item)
        if item["closing"] or item["demo"]:
            continue
        if last is None:
            attention.append({**item, "reason": "no_bill_yet"})
        elif item["days_quiet"] >= ATTENTION_DAYS:
            attention.append({**item, "reason": "quiet"})
    attention.sort(key=lambda s: (s["days_quiet"] is None, -(s["days_quiet"] or 0)))  # longest quiet first

    rows = [r for r in rows if r["business_id"] not in demo]  # from here on, the real shops' bills only
    this_week, last_week = _sum(rows, week), _sum(rows, _day(13), _day(7))
    roles = {r["_id"]: r["n"] async for r in await rollups.aggregate(db.users, [
        {"$match": {**not_demo, "active": {"$ne": False}}}, {"$group": {"_id": "$role", "n": {"$sum": 1}}}])}
    since_month_iso = (datetime.now(timezone.utc) - timedelta(days=DAYS)).isoformat()
    real = [s for s in listed if not s["demo"]]
    return {
        "today": today,
        "shops": {"total": len(real), "new_7d": sum(1 for s in real if s["joined"] >= week),
                  "active_7d": sum(1 for s in real if s["bills_7d"])},
        "demo_not_counted": len(demo),
        "users": {"owners": roles.get("owner", 0), "staff": sum(n for r, n in roles.items() if r != "owner")},
        "periods": {
            "today": {**_sum(rows, today), "before": _sum(rows, _day(1), _day(1))["bills"]},
            "week": {**this_week, "before": last_week["bills"]},
            "month": _sum(rows, month),
        },
        "bills_all": await db.invoices.count_documents({**not_demo, "status": {"$ne": "Cancelled"}}),
        "days": _series(rows, month),
        "orders": {
            "open_quotes": await db.carts.count_documents({
                **not_demo, "items.0": {"$exists": True},
                "saved_at": {"$gte": datetime.now(timezone.utc) - timedelta(days=QUOTE_DAYS)}}),
            "supplier_bills_30d": await db.purchases.count_documents(
                {**not_demo, "created_at": {"$gte": since_month_iso}}),
        },
        "ai_scans_month": await db.ai_calls.count_documents({**not_demo, "at": {"$gte": _month_start()}}),
        "attention": attention,
        "shop_list": listed,
    }


@router.get("/shops/{business_id}")
async def shop(business_id: str, admin: dict = Depends(auth.require("admin"))):
    db = get_db()
    s = await db.businesses.find_one({"id": business_id},
                                     {"_id": 0, "id": 1, "name": 1, "created_at": 1, "demo": 1, "deletion": 1})
    if not s:
        raise HTTPException(404, "Not found.")
    today, week, month = _day(0), _day(6), _day(DAYS - 1)
    rows = await _bills_by_shop_and_day(db, month, business_id)
    last_day = await _last_bill_day(db, business_id)
    last_at = None
    if last_day:
        doc = await db.invoices.find_one({"business_id": business_id, "date_key": last_day,
                                          "status": {"$ne": "Cancelled"}}, {"_id": 0, "created_at": 1},
                                         sort=[("created_at", -1)])
        last_at = doc and doc.get("created_at")
    owner = await db.users.find_one({"business_id": business_id, "role": "owner"},
                                    {"_id": 0, "name": 1, "phone": 1}) or {}
    since_month_iso = (datetime.now(timezone.utc) - timedelta(days=DAYS)).isoformat()
    bid = {"business_id": business_id}
    return {
        "id": s["id"], "name": s.get("name") or "", "joined": (s.get("created_at") or "")[:10],
        "demo": bool(s.get("demo")), "closing": bool(s.get("deletion")),
        "owner": {"name": owner.get("name") or "", "phone": owner.get("phone") or ""},
        "last_bill_at": last_at, "days_quiet": _days_since(last_day, today) if last_day else None,
        "bills_7d": _sum(rows, week)["bills"], "bills_30d": _sum(rows, month)["bills"],
        "sales_30d": _sum(rows, month)["sales"], "cancelled_30d": _sum(rows, month)["cancelled"],
        "bills_all": await db.invoices.count_documents({**bid, "status": {"$ne": "Cancelled"}}),
        "days": _series(rows, month),
        "counts": {
            "products": await db.products.count_documents({**bid, "deleted_at": None}),
            "customers": await db.customers.count_documents({**bid, "erased_at": None}),
            "staff": await db.users.count_documents({**bid, "role": {"$ne": "owner"}, "active": {"$ne": False}}),
            "open_quotes": await db.carts.count_documents({
                **bid, "items.0": {"$exists": True},
                "saved_at": {"$gte": datetime.now(timezone.utc) - timedelta(days=QUOTE_DAYS)}}),
            "supplier_bills_30d": await db.purchases.count_documents({**bid, "created_at": {"$gte": since_month_iso}}),
            "ai_scans_month": await db.ai_calls.count_documents({**bid, "at": {"$gte": _month_start()}}),
        },
    }
