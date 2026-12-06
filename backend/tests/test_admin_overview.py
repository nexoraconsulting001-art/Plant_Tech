"""App overview for app admins: who may see it, the numbers, quiet shops, and no customer details."""
from datetime import timedelta

from conftest import Shop, run

import db as db_module
from common import date_key, now_ist


def db():
    return db_module.state.db if db_module.state.db is not None else db_module.get_db()


def bill(shop, product, price=100, phone="9811100001", name="Asha Customer"):
    r = shop.post("/api/invoices", {"items": [{"product_id": product["id"], "name": product["name"], "quantity": 1,
                                               "price": price}], "customer_phone": phone, "customer_name": name})
    assert r.status_code == 200, r.text
    return r.json()


def test_only_app_admins_see_the_overview(client):
    owner = Shop(client)
    _, worker = owner.worker()
    for url in ("/api/admin/overview", "/api/admin/shops/x"):
        assert owner.get(url).status_code == 403
        assert client.get(url, headers=worker).status_code == 403
        assert client.get(url).status_code == 401


def test_overview_counts_bills_sales_and_shops(client):
    a = Shop(client, phone="9811122334", name="Asha")
    Shop(client, phone="9811155667", name="Bala")  # no bill yet
    admin = Shop(client, phone="9000000001", name="Admin", admin=True)
    a.worker()
    plant = a.product("Money Plant", 150, 20)
    bill(a, plant, 150)
    bill(a, plant, 250, phone="9811100002")
    gone = bill(a, plant, 999, phone="9811100003")
    run(db().invoices.update_one({"id": gone["id"]}, {"$set": {"status": "Cancelled"}}))

    r = admin.get("/api/admin/overview")
    assert r.status_code == 200, r.text
    o = r.json()
    assert o["shops"] == {"total": 3, "new_7d": 3, "active_7d": 1}
    assert o["users"] == {"owners": 3, "staff": 1}
    assert o["periods"]["today"]["bills"] == 2
    assert o["periods"]["today"]["cancelled"] == 1
    assert o["periods"]["week"]["sales"] == o["periods"]["month"]["sales"] == 400
    assert len(o["days"]) == 30 and o["days"][-1] == {"date": date_key(), "bills": 2, "sales": 400}

    shops = {s["id"]: s for s in o["shop_list"]}
    sa = next(s for s in shops.values() if s["name"] == "Asha's Nursery")
    assert (sa["bills_7d"], sa["bills_30d"], sa["sales_30d"], sa["days_quiet"]) == (2, 2, 400, 0)
    attention = {s["name"]: s["reason"] for s in o["attention"]}
    assert attention == {"Bala's Nursery": "no_bill_yet", "Admin's Nursery": "no_bill_yet"}

    # Counts and totals only: no customer's name or phone anywhere in the answer.
    assert "Asha Customer" not in r.text and "9811100001" not in r.text


def test_a_shop_quiet_for_a_week_needs_a_look(client):
    a = Shop(client)
    admin = Shop(client, phone="9000000001", name="Admin", admin=True)
    old = bill(a, a.product("Rose", 80, 5), 80)
    ten_days_ago = date_key(now_ist() - timedelta(days=10))
    run(db().invoices.update_one({"id": old["id"]}, {"$set": {"date_key": ten_days_ago}}))

    o = admin.get("/api/admin/overview").json()
    quiet = next(s for s in o["attention"] if s["reason"] == "quiet")
    assert quiet["name"] == "Suresh's Nursery" and quiet["days_quiet"] == 10
    assert o["shops"]["active_7d"] == 0
    assert o["attention"][0]["reason"] == "quiet"  # quiet shops first, then the ones with no bill yet


def test_one_shop_shows_its_owner_and_setup(client):
    a = Shop(client)
    a.worker()
    admin = Shop(client, phone="9000000001", name="Admin", admin=True)
    bill(a, a.product("Tulsi", 60, 9), 60)
    bid = run(db().businesses.find_one({"name": "Suresh's Nursery"}))["id"]

    r = admin.get(f"/api/admin/shops/{bid}")
    assert r.status_code == 200, r.text
    s = r.json()
    assert s["owner"] == {"name": "Suresh", "phone": "+919811122334"}
    assert (s["bills_7d"], s["bills_all"], s["sales_30d"], s["days_quiet"]) == (1, 1, 60, 0)
    assert s["last_bill_at"]
    assert s["counts"]["products"] == 1 and s["counts"]["customers"] == 1 and s["counts"]["staff"] == 1
    assert "Asha Customer" not in r.text and "9811100001" not in r.text
    assert admin.get("/api/admin/shops/nope").status_code == 404
