"""Discounts: rupees off a single item's whole line, then a percentage (or, from older apps, rupees) off the order.
Prices include GST, which is worked out on what the customer pays."""
import csv
import io
import uuid

import pytest

import db as db_module
import gst
from conftest import Shop, run


def _bill(shop, *lines, **extra):
    """lines: (product, quantity, price, item discount)."""
    body = {"items": [{"product_id": p["id"], "name": p["name"], "quantity": q, "price": price,
                       **({"discount": off} if off else {})} for p, q, price, off in lines],
            "customer_name": "Kavita", "customer_phone": "9811100011", **extra}
    return shop.post("/api/invoices", body)


@pytest.fixture
def shop(client):
    return Shop(client, gst=True)


def test_item_discount_is_off_the_whole_line(shop):
    basil = shop.product("Holy Basil", 30, 50)
    inv = _bill(shop, (basil, 10, 30, 50)).json()
    line = inv["items"][0]
    assert line["discount"] == 50 and line["amount"] == 250 and line["net"] == 250
    assert (inv["subtotal"], inv["items_discount"], inv["discount"], inv["grand_total"]) == (250, 50, 0, 250)
    assert "discount_percent" not in inv


def test_order_percent_comes_after_item_discounts(shop):
    basil, rose = shop.product("Holy Basil", 30, 50), shop.product("Rose", 150, 50)
    inv = _bill(shop, (basil, 10, 30, 50), (rose, 1, 150, 0), discount_percent=10, discount=999).json()
    assert (inv["subtotal"], inv["discount"], inv["discount_percent"], inv["grand_total"]) == (400, 40, 10, 360)
    assert [l["net"] for l in inv["items"]] == [225, 135]


def test_gst_is_worked_out_after_the_discounts(shop):
    pot = shop.product("Clay Pot", 118, 10, category="Pots")
    inv = _bill(shop, (pot, 2, 118, 23.6)).json()
    assert inv["grand_total"] == 212.4 and inv["gst_total"] == 32.4
    assert inv["gst_breakup"] == [{"rate": 18, "taxable": 180, "tax": 32.4}]


def test_percent_to_the_paisa(shop):
    rose = shop.product("Rose", 333, 50)
    inv = _bill(shop, (rose, 1, 333, 0), discount_percent=15).json()
    assert inv["discount"] == 49.95 and inv["grand_total"] == 283.05
    assert gst.percent_of(0.1, 5) == 0.01 and gst.percent_of(1.3, 50) == 0.65  # half a paisa goes up
    free = _bill(shop, (rose, 1, 333, 0), discount_percent=100).json()
    assert free["grand_total"] == 0


@pytest.mark.parametrize("off", [30, 50])
def test_item_discount_must_be_less_than_the_line(shop, off):
    basil = shop.product("Holy Basil", 30, 50)
    r = _bill(shop, (basil, 1, 30, off))
    assert r.status_code == 400 and r.json()["code"] == "line_discount_too_big", r.text
    assert "Holy Basil" in r.json()["detail"] and "₹30" in r.json()["detail"]
    assert shop.get(f"/api/products/{basil['id']}").json()["stock"] == 50  # nothing sold
    for bad in ({"discount_percent": 101}, {"discount_percent": -1}):
        assert _bill(shop, (basil, 1, 30, 0), **bad).status_code == 422
    assert _bill(shop, (basil, 1, 30, -5)).status_code == 422


def test_older_apps_rupee_discount_still_works(shop):
    rose = shop.product("Rose", 150, 50)
    inv = _bill(shop, (rose, 2, 150, 0), discount=20).json()
    assert inv["discount"] == 20 and inv["grand_total"] == 280
    assert "items_discount" not in inv and "discount_percent" not in inv and "discount" not in inv["items"][0]
    page = shop.c.get(f"/i/{inv['public_token']}").text
    assert "<span>Discount</span>" in page and "You saved" not in page  # prints as before


def test_printed_bill_shows_both_discounts_and_the_saving(shop):
    basil, rose = shop.product("Holy Basil", 30, 50), shop.product("Rose", 150, 50)
    inv = _bill(shop, (basil, 10, 30, 50), (rose, 1, 150, 0), discount_percent=12.5).json()
    page = shop.c.get(f"/i/{inv['public_token']}").text
    assert "Discount −₹50" in page and "<s>₹300</s>" in page and "₹250" in page
    assert "<span>Discount 12.5%</span><span>−₹50</span>" in page and "You saved ₹100" in page and "₹350" in page


def test_a_quote_keeps_and_prints_the_discounts(shop):
    basil = shop.product("Holy Basil", 30, 50)
    kavita = shop.post("/api/customers", {"name": "Kavita", "phone": "+919811100011"}).json()
    line = {"product_id": basil["id"], "name": "Holy Basil", "quantity": 10, "price": 30, "discount": 50}
    body = {"customer_id": kavita["id"], "items": [line], "discount": 25, "discount_percent": 10}
    assert shop.c.put("/api/orders/cart", headers=shop.h, json=body).status_code == 200
    saved = shop.get("/api/orders/cart", params={"customer_id": kavita["id"]}).json()
    assert saved["items"][0]["discount"] == 50 and saved["discount_percent"] == 10
    assert shop.get("/api/orders/cart/open").json()[0]["total"] == 225
    page = shop.post("/api/orders/cart/quote.html", body).text
    assert "Discount −₹50" in page and "Discount 10%" in page and "You saved ₹75" in page and "₹225" in page
    # a discount still being typed (as big as the line) is saved, not counted, and can't be quoted
    body["items"] = [{**line, "discount": 300}]
    assert shop.c.put("/api/orders/cart", headers=shop.h, json=body).status_code == 200
    assert shop.get("/api/orders/cart/open").json()[0]["total"] == 270
    assert shop.post("/api/orders/cart/quote.html", body).json()["code"] == "line_discount_too_big"


def test_correcting_a_bill_replaces_its_discounts(shop):
    basil = shop.product("Holy Basil", 30, 50)
    old = _bill(shop, (basil, 10, 30, 50), discount_percent=10).json()
    r = shop.post(f"/api/invoices/{old['id']}/correct", {
        "items": [{"product_id": basil["id"], "name": "Holy Basil", "quantity": 1, "price": 30}],
        "customer_id": old["customer_id"]})
    assert r.status_code == 200, r.text
    assert r.json()["grand_total"] == 30 and "items_discount" not in r.json()
    assert shop.get("/api/reports/sales", params={"range": "day"}).json()["sales"] == 30


def test_a_retry_finds_its_bill_and_a_changed_discount_does_not(shop):
    basil = shop.product("Holy Basil", 30, 50)
    body = {"items": [{"product_id": basil["id"], "name": "Holy Basil", "quantity": 10, "price": 30, "discount": 50}],
            "customer_name": "Kavita", "customer_phone": "9811100011", "discount_percent": 10}
    send = lambda b: shop.c.post("/api/invoices", headers={**shop.h, "Idempotency-Key": key}, json=b)  # noqa: E731
    key = str(uuid.uuid4())
    first = send(body).json()
    assert send(body).json()["id"] == first["id"]
    assert send({**body, "discount_percent": 15}).status_code == 409
    assert send({**body, "items": [{**body["items"][0], "discount": 40}]}).status_code == 409


def test_reports_and_exports_show_item_discounts_apart(shop):
    basil = shop.product("Holy Basil", 30, 50, cost_price=10)
    inv = _bill(shop, (basil, 10, 30, 50), discount_percent=10).json()
    me = shop.get("/api/reports/employees", params={"range": "day"}).json()["people"][0]
    assert me["items_discount"] == 50 and me["discount"] == 25 and me["sales"] == 225
    sales = shop.get("/api/reports/sales", params={"range": "day"}).json()
    assert sales["items"][0]["amount"] == 225 and sales["profit"] == 125  # after both discounts
    r = shop.get("/api/reports/sales/export", params={"range": "day", "format": "csv"})
    head, row = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig"))))
    got = dict(zip(head, row))
    assert [float(got[k]) for k in ("Items total", "Discount", "Total", "Item discounts", "Discount %")] == [250, 25, 225, 50, 10]
    saved = run(db_module.state.db.invoices.find_one({"id": inv["id"]}))
    assert float(gst.saved_split(saved, inter_state=False).value) == 225
