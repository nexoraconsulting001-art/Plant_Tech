"""Quotes (routers/carts.py): every open quote listed on New order, kept 30 days, printed as a QUOTATION; billing
it with "Create order" empties it, on credit too."""
import uuid
from datetime import datetime, timedelta, timezone

import db as db_module
from conftest import Shop, run


def _customer(shop, name="Kavita", phone="+919811100011"):
    return shop.post("/api/customers", {"name": name, "phone": phone}).json()


def _save(shop, customer, items, discount=0):
    r = shop.c.put("/api/orders/cart", headers=shop.h, json={"customer_id": customer["id"], "items": items, "discount": discount})
    assert r.status_code == 200, r.text


def test_open_quotes_lists_every_day_newest_first(client):
    shop = Shop(client)
    plant = shop.product("Money Plant", 250, 10)
    kavita, rahul, old = _customer(shop), _customer(shop, "Rahul", "+919811100022"), _customer(shop, "Old", "+919811100033")
    line = [{"product_id": plant["id"], "name": "Money Plant", "quantity": 2, "price": 250}]
    for c in (old, kavita, rahul):
        _save(shop, c, line)
    now = datetime.now(timezone.utc)
    carts = db_module.state.db.carts
    run(carts.update_one({"customer_id": kavita["id"]}, {"$set": {"saved_at": now - timedelta(days=3)}}))
    run(carts.update_one({"customer_id": old["id"]}, {"$set": {"saved_at": now - timedelta(days=31)}}))
    quotes = shop.get("/api/orders/cart/open").json()
    assert [q["customer"]["name"] for q in quotes] == ["Rahul", "Kavita"]  # 31 days old: gone
    assert quotes[1]["total"] == 500 and quotes[1]["lines"] == 1
    assert [d["customer"]["name"] for d in shop.get("/api/orders/cart/today").json()] == ["Rahul"]  # older apps
    _, seller = shop.worker(phone="9822233446", sell=False)
    assert client.get("/api/orders/cart/open", headers=seller).status_code == 403


def test_quote_prints_as_a_quotation(client):
    shop = Shop(client, gst=True)
    plant = shop.product("Money Plant", 250, 10)
    pot = shop.product("Clay Pot", 118, 10, category="Pots")
    kavita = _customer(shop)
    items = [{"product_id": plant["id"], "name": "Money Plant", "quantity": 2, "price": 240},
             {"product_id": pot["id"], "name": "Clay Pot", "quantity": 1.5, "price": 118},
             {"product_id": "loose-1", "name": "Twine", "quantity": 1, "price": 20}]
    quote = lambda c, s=shop, i=items: s.post("/api/orders/cart/quote.html", {"customer_id": c["id"], "items": i, "discount": 17})  # noqa: E731
    r = quote(kavita)
    assert r.status_code == 200, r.text
    page = r.text
    assert "QUOTATION" in page and "Quotation for" in page and "Kavita" in page and "VALID UNTIL" in page
    assert ">1.5 pcs<" in page and "Twine" in page and "PAID" not in page and "Authorised signatory" not in page
    assert "₹660" in page  # 480 + 177 + 20 - 17
    assert "Includes GST 18%" in page
    # no stock is taken by a quote
    assert shop.get(f"/api/products/{pot['id']}").json()["stock"] == 10
    # an empty quote, another shop's customer
    assert quote(kavita, i=[]).status_code == 400
    other = Shop(client, phone="9811122999", name="Other")
    assert quote(kavita, s=other).status_code == 400  # another shop's customer


def test_create_order_on_credit_empties_the_quote(client):
    shop = Shop(client, gst=False)
    plant = shop.product("Money Plant", 250, 10)
    kavita = _customer(shop)
    line = {"product_id": plant["id"], "name": "Money Plant", "quantity": 2, "price": 250}
    _save(shop, kavita, [line])
    r = shop.c.post("/api/invoices", headers={**shop.h, "Idempotency-Key": str(uuid.uuid4())},
                    json={"items": [line], "customer_id": kavita["id"], "payment_method": "Credit"})
    assert r.status_code == 200, r.text
    assert shop.get("/api/orders/cart/open").json() == []
    assert shop.get("/api/orders/cart", params={"customer_id": kavita["id"]}).json() is None
    assert shop.get(f"/api/customers/{kavita['id']}/ledger").json()["outstanding"] == 500


def test_quotes_ttl_index_moves_to_30_days(client, mongo):
    import importlib

    from conftest import TEST_DB

    m = importlib.import_module("migrations.1104_quotes_30_days")
    coll = mongo[TEST_DB].carts
    run(db_module.state.db.command("collMod", "carts", index={"keyPattern": {"saved_at": 1}, "expireAfterSeconds": 7 * 86400}))
    assert coll.index_information()["saved_at_1"]["expireAfterSeconds"] == 7 * 86400
    run(m.up(db_module.state.db))
    assert coll.index_information()["saved_at_1"]["expireAfterSeconds"] == 30 * 86400
    run(m.up(db_module.state.db))  # again: nothing to do
