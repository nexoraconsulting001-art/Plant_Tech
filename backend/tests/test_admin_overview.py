"""App overview for app admins: who may see it, the numbers, quiet shops, and no customer details."""
from datetime import datetime, timedelta, timezone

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


def test_demo_shops_are_listed_but_not_counted(client):
    real = Shop(client, phone="9811122334", name="Asha")
    demo = Shop(client, phone="9811155667", name="Bala")
    Shop(client, phone="9811155668", name="Chetan")  # a demo shop without bills needs no look either
    admin = Shop(client, phone="9000000001", name="Admin", admin=True)
    demo.worker()
    real_id, demo_id, empty_id = (run(db().businesses.find_one({"name": f"{n}'s Nursery"}))["id"]
                                  for n in ("Asha", "Bala", "Chetan"))
    bill(real, real.product("Tulsi", 60, 9), 60)
    bill(demo, demo.product("Money Plant", 150, 20), 150)
    cancelled = bill(demo, demo.product("Rose", 80, 5), 80, phone="9811100002")
    run(db().invoices.update_one({"id": cancelled["id"]}, {"$set": {"status": "Cancelled"}}))
    now = datetime.now(timezone.utc)
    for bid in (real_id, demo_id):
        run(db().carts.insert_one({"id": f"c-{bid}", "business_id": bid, "customer_id": f"x-{bid}",
                                   "items": [{"name": "Tulsi"}], "saved_at": now}))
        run(db().purchases.insert_one({"id": f"p-{bid}", "business_id": bid, "created_at": now.isoformat()}))
        run(db().ai_calls.insert_one({"id": f"a-{bid}", "business_id": bid, "at": now}))
    run(db().businesses.update_many({"id": {"$in": [demo_id, empty_id]}}, {"$set": {"demo": True}}))

    r = admin.get("/api/admin/overview")
    assert r.status_code == 200, r.text
    o = r.json()
    assert o["demo_not_counted"] == 2
    assert o["shops"] == {"total": 2, "new_7d": 2, "active_7d": 1}
    assert o["users"] == {"owners": 2, "staff": 0}
    for period in ("today", "week", "month"):
        p = o["periods"][period]
        assert (p["bills"], p["sales"], p["cancelled"]) == (1, 60, 0), period
    assert o["days"][-1] == {"date": date_key(), "bills": 1, "sales": 60}
    assert o["bills_all"] == 1
    assert o["orders"] == {"open_quotes": 1, "supplier_bills_30d": 1} and o["ai_scans_month"] == 1
    assert [s["name"] for s in o["attention"]] == ["Admin's Nursery"]

    # Still in the list, marked, with its own numbers; its own page works too.
    row = next(s for s in o["shop_list"] if s["id"] == demo_id)
    assert row["demo"] is True and (row["bills_30d"], row["sales_30d"]) == (1, 150)
    page = admin.get(f"/api/admin/shops/{demo_id}").json()
    assert page["demo"] is True and page["days"][-1] == {"date": date_key(), "bills": 1, "sales": 150}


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
    run(db().invoices.update_one({"id": old["id"]}, {"$set": {"date_key": date_key(now_ist() - timedelta(days=90))}}))
    o = admin.get("/api/admin/overview").json()
    assert (o["periods"]["month"]["bills"], o["bills_all"]) == (0, 1)  # all time goes past the 30 days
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
