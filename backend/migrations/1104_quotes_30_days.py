"""Quotes (saved orders, routers/carts.py) are kept 30 days after their last change instead of 7 (owner, Dec 2026):
the TTL index on carts.saved_at gets the new time (collMod; made if it is missing)."""
import logging

from routers import carts

log = logging.getLogger("migrations")


async def up(db):
    seconds = carts.KEEP_DAYS * 86400
    names = {ix["name"]: ix async for ix in await db.carts.list_indexes()}
    ttl = next((ix for ix in names.values() if dict(ix["key"]) == {"saved_at": 1}), None)
    if ttl is None:
        await db.carts.create_index("saved_at", expireAfterSeconds=seconds)
    elif ttl.get("expireAfterSeconds") != seconds:
        await db.command("collMod", "carts", index={"keyPattern": {"saved_at": 1}, "expireAfterSeconds": seconds})
    log.info("carts: quotes kept %d days", carts.KEEP_DAYS)
