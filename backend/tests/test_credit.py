"""Credit (udhaar) and the customer's ledger (routers/ledger.py): bills on credit in full or in part, payments,
opening balance, cancel and correct, reports and exports."""
import csv
import io
import uuid
import zipfile

import pytest

import db as db_module
import invoice_html
from conftest import Shop, run


def _bill(shop, items, customer, headers=None, **extra):
    r = shop.c.post("/api/invoices", headers=headers or shop.h, json={"items": items, "customer_id": customer["id"], **extra})
    assert r.status_code == 200, r.text
    return r.json()


def _line(p, qty, price=None):
    return {"product_id": p["id"], "name": p["name"], "quantity": qty, "price": p["selling_price"] if price is None else price}


def _ledger(shop, customer):
    r = shop.get(f"/api/customers/{customer['id']}/ledger")
    assert r.status_code == 200, r.text
    return r.json()


def _pay(shop, customer, amount, method="Cash", key=None, headers=None, **extra):
    h = {**(headers or shop.h), **({"Idempotency-Key": key} if key else {})}
    return shop.c.post(f"/api/customers/{customer['id']}/payments", headers=h,
                       json={"amount": amount, "method": method, **extra})


@pytest.fixture
def shop(client):
    s = Shop(client, gst=False)
    s.rose = s.product("Rose", 470, 50)
    s.pot = s.product("Clay Pot", 100, 50, category="Pots")
    s.meena = s.post("/api/customers", {"name": "Meena", "phone": "9811100011"}).json()
    s.bid = s.meena["business_id"]
    return s


def test_the_owners_example_3400_plus_470_less_3000_is_870(shop):
    assert shop.post(f"/api/customers/{shop.meena['id']}/opening-balance", {"amount": 3400}).json() == {"outstanding": 3400}
    inv = _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Credit")
    assert inv["payment_method"] == "Credit" and inv["credit_amount"] == 470 and inv["paid_amount"] == 0
    assert _ledger(shop, shop.meena)["outstanding"] == 3870
    r = _pay(shop, shop.meena, 3000, "UPI", note="Paid at the counter")
    assert r.status_code == 200, r.text
    assert r.json()["outstanding"] == 870 and r.json()["entry"]["amount"] == -3000
    led = _ledger(shop, shop.meena)
    assert led["outstanding"] == 870
    assert [(e["type"], e["amount"], e["balance"]) for e in led["entries"]] == [
        ("payment", -3000, 870), ("sale", 470, 3870), ("opening", 3400, 3400)]
    assert led["entries"][0]["method"] == "UPI" and led["entries"][0]["note"] == "Paid at the counter"
    assert led["entries"][1]["bill"]["invoice_number"] == inv["invoice_number"]
    assert led["opening_editable"] is False
    assert shop.get(f"/api/customers/{shop.meena['id']}").json()["outstanding"] == 870
    # the opening balance is locked once anything else is in the ledger
    r = shop.post(f"/api/customers/{shop.meena['id']}/opening-balance", {"amount": 100})
    assert r.status_code == 400 and r.json()["code"] == "opening_locked"


def test_part_payment_puts_the_rest_on_credit(shop):
    inv = _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Cash", paid_amount=200)
    assert inv["payment_method"] == "Cash" and inv["paid_amount"] == 200 and inv["credit_amount"] == 270
    assert inv["grand_total"] == 470
    assert _ledger(shop, shop.meena)["outstanding"] == 270
    page = invoice_html.render(inv, {"name": "Shop"})
    assert "PAID ₹200 (Cash) · ON CREDIT ₹270" in page
    full = _bill(shop, [_line(shop.pot, 2)], shop.meena, payment_method="Credit")
    assert "ON CREDIT · ₹200" in invoice_html.render(full, {"name": "Shop"})
    # paid in full: nothing on credit, the bill looks as before
    paid = _bill(shop, [_line(shop.pot, 1)], shop.meena, payment_method="UPI", paid_amount=100)
    assert "credit_amount" not in paid and "paid_amount" not in paid
    # more than the bill counts as the bill; nothing paid now is a credit bill
    more = _bill(shop, [_line(shop.pot, 1)], shop.meena, payment_method="Card", paid_amount=500)
    assert "credit_amount" not in more
    zero = _bill(shop, [_line(shop.pot, 1)], shop.meena, payment_method="Cash", paid_amount=0)
    assert zero["payment_method"] == "Credit" and zero["credit_amount"] == 100
    assert _ledger(shop, shop.meena)["outstanding"] == 270 + 200 + 100
    # the customer's bills say what was on credit
    bills = shop.get(f"/api/customers/{shop.meena['id']}").json()["invoices"]
    assert {b["invoice_number"]: b.get("credit_amount", 0) for b in bills}[inv["invoice_number"]] == 270


def test_cancel_and_correct_take_the_credit_back(shop):
    inv = _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Credit")
    assert _ledger(shop, shop.meena)["outstanding"] == 470
    r = shop.post(f"/api/invoices/{inv['id']}/correct", {"items": [_line(shop.pot, 3)], "customer_id": shop.meena["id"],
                                                          "payment_method": "Cash", "paid_amount": 100, "reason": "Wrong item"})
    assert r.status_code == 200, r.text
    new = r.json()
    assert new["credit_amount"] == 200
    led = _ledger(shop, shop.meena)
    assert led["outstanding"] == 200
    assert [(e["type"], e["amount"], e["balance"]) for e in led["entries"]] == [
        ("sale", 200, 200), ("correct", -470, 0), ("sale", 470, 470)]
    assert shop.post(f"/api/invoices/{new['id']}/cancel", {"reason": "Returned"}).status_code == 200
    led = _ledger(shop, shop.meena)
    assert led["outstanding"] == 0 and led["entries"][0]["type"] == "cancel" and led["entries"][0]["amount"] == -200
    # a bill paid in full leaves the ledger alone when cancelled
    paid = _bill(shop, [_line(shop.pot, 1)], shop.meena)
    assert shop.post(f"/api/invoices/{paid['id']}/cancel", {"reason": "x"}).status_code == 200
    assert len(_ledger(shop, shop.meena)["entries"]) == 4


def test_a_cancel_after_a_payment_leaves_an_advance(shop):
    inv = _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Credit")
    assert _pay(shop, shop.meena, 470).status_code == 200
    assert shop.post(f"/api/invoices/{inv['id']}/cancel", {"reason": "Returned"}).status_code == 200
    assert _ledger(shop, shop.meena)["outstanding"] == -470  # the shop owes the customer


def test_payment_is_saved_once_and_never_more_than_owed(shop):
    _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Credit")
    r = _pay(shop, shop.meena, 500)
    assert r.status_code == 400 and r.json()["code"] == "payment_too_much"
    assert r.json()["params"] == {"name": "Meena", "owes": "₹470"}
    key = str(uuid.uuid4())
    first = _pay(shop, shop.meena, 300, key=key)
    again = _pay(shop, shop.meena, 300, key=key)
    assert first.status_code == again.status_code == 200
    assert again.headers.get("Idempotent-Replayed") == "true" and again.json()["entry"]["id"] == first.json()["entry"]["id"]
    assert _ledger(shop, shop.meena)["outstanding"] == 170
    changed = _pay(shop, shop.meena, 100, key=key)
    assert changed.status_code == 409 and changed.json()["code"] == "idempotency_mismatch"
    assert _pay(shop, shop.meena, 0).status_code == 422
    assert _pay(shop, shop.meena, 10, method="Credit").status_code == 422
    entry = run(db_module.state.db.audit_log.find_one({"action": "customer.payment"}))
    assert entry and entry["details"] == {"amount": 300, "method": "Cash"}


def test_opening_balance_is_the_owners_and_editable_until_used(shop):
    cid = shop.meena["id"]
    _, worker = shop.worker()
    assert shop.c.post(f"/api/customers/{cid}/opening-balance", headers=worker, json={"amount": 10}).status_code == 403
    assert shop.post(f"/api/customers/{cid}/opening-balance", {"amount": 1000}).json()["outstanding"] == 1000
    assert shop.post(f"/api/customers/{cid}/opening-balance", {"amount": 1200}).json()["outstanding"] == 1200
    led = _ledger(shop, shop.meena)
    assert led["opening_editable"] and [(e["type"], e["amount"], e["balance"]) for e in led["entries"]] == [("opening", 1200, 1200)]
    assert shop.post(f"/api/customers/{cid}/opening-balance", {"amount": 0}).json()["outstanding"] == 0


def test_who_may_sell_on_credit_and_take_payments(shop):
    _, worker = shop.worker()
    inv = _bill(shop, [_line(shop.rose, 1)], shop.meena, headers=worker, payment_method="Credit")
    assert inv["credit_amount"] == 470
    assert _pay(shop, shop.meena, 70, headers=worker).status_code == 200
    _, seller = shop.worker(phone="9833344556", customers=False)
    _bill(shop, [_line(shop.pot, 1)], shop.meena, headers=seller, payment_method="Credit")  # anyone who sells
    assert _pay(shop, shop.meena, 10, headers=seller).status_code == 403
    assert shop.c.get(f"/api/customers/{shop.meena['id']}/ledger", headers=seller).status_code == 403
    other = Shop(shop.c, phone="9899988877", name="Other")
    assert other.get(f"/api/customers/{shop.meena['id']}/ledger").status_code == 404
    assert _pay(other, shop.meena, 10).status_code == 404


def test_outstanding_list_and_new_order_shows_what_is_owed(shop):
    ravi = shop.post("/api/customers", {"name": "Ravi", "phone": "9811100022"}).json()
    _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Credit")
    _bill(shop, [_line(shop.pot, 1)], ravi, payment_method="UPI", paid_amount=40)
    out = shop.get("/api/customers/outstanding").json()
    assert out["total"] == 530 and out["count"] == 2
    assert [(c["name"], c["outstanding"]) for c in out["customers"]] == [("Meena", 470), ("Ravi", 60)]
    found = {c["name"]: c for c in shop.get("/api/customers/find", params={"q": "Meena"}).json()}
    assert found["Meena"]["outstanding"] == 470


@pytest.mark.parametrize("rollups_on", [False, True])
def test_reports_split_credit_and_count_payments(shop, monkeypatch, rollups_on):
    if rollups_on:
        monkeypatch.setenv("REPORTS_FROM_ROLLUPS", "1")
    else:
        monkeypatch.delenv("REPORTS_FROM_ROLLUPS", raising=False)
    _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Cash", paid_amount=200)  # 200 cash, 270 credit
    _bill(shop, [_line(shop.pot, 1)], shop.meena, payment_method="Credit")  # 100 credit
    _bill(shop, [_line(shop.pot, 1)], shop.meena, payment_method="UPI")  # 100 UPI
    assert _pay(shop, shop.meena, 150, "Card").status_code == 200

    summary = shop.get("/api/invoices/summary").json()
    assert summary["orders"] == 3 and summary["sales"] == 670
    assert summary["by_method"] == {"Cash": 200, "UPI": 100, "Card": 0, "Credit": 370}
    credit = shop.get("/api/invoices/summary", params={"method": "Credit"}).json()
    assert credit["orders"] == 2 and credit["sales"] == 370
    cash = shop.get("/api/invoices/summary", params={"method": "Cash"}).json()
    assert cash["orders"] == 1 and cash["sales"] == 200
    assert len(shop.get("/api/invoices", params={"method": "Credit"}).json()) == 2

    report = shop.get("/api/reports/sales", params={"range": "today"}).json()
    assert report["sales"] == 670 and report["by_method"]["Credit"] == 370 and report["by_method"]["Cash"] == 200
    assert report["payments"] == {"total": 150, "by_method": {"Cash": 0, "UPI": 0, "Card": 150}}
    assert shop.get("/api/dashboard/today").json()["by_method"]["Credit"] == 370


def test_rollups_rebuild_keeps_the_credit_split(shop, monkeypatch):
    import rollups

    monkeypatch.setenv("REPORTS_FROM_ROLLUPS", "1")
    _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Card", paid_amount=400)
    before = shop.get("/api/invoices/summary").json()
    run(rollups.rebuild(db_module.state.db, shop.bid))
    assert shop.get("/api/invoices/summary").json() == before
    assert before["by_method"]["Card"] == 400 and before["by_method"]["Credit"] == 70


def test_exports_show_paid_now_on_credit_and_payments(shop):
    _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Cash", paid_amount=200)
    assert _pay(shop, shop.meena, 120, "UPI", note="part").status_code == 200
    r = shop.get("/api/reports/sales/export", params={"range": "day", "format": "csv"})
    rows = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig"))))
    assert rows[0][12:14] == ["Paid now", "On credit"] and rows[1][12:14] == ["200.0", "270.0"]
    r = shop.get("/api/reports/sales/export", params={"range": "day"})
    z = zipfile.ZipFile(io.BytesIO(r.content))
    assert 'name="Payments"' in z.read("xl/workbook.xml").decode()
    shared = z.read("xl/sharedStrings.xml").decode()
    assert "Payments received" in shared and "Meena" in shared and "part" in shared and "Received by" in shared


def test_demo_refresh_moves_payment_days(shop):
    from datetime import date, timedelta

    import demo_data
    from common import date_key

    _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Credit")
    _pay(shop, shop.meena, 100)
    run(demo_data.shift_dates(db_module.state.db, shop.bid, 2))
    entries = run(db_module.state.db.customer_ledger.find({"business_id": shop.bid}).to_list(10))
    assert {e["date_key"] for e in entries} == {(date.fromisoformat(date_key()) + timedelta(days=2)).isoformat()}


def test_daily_summary_splits_credit(shop, monkeypatch):
    import notify
    from common import date_key

    monkeypatch.delenv("REPORTS_FROM_ROLLUPS", raising=False)
    _bill(shop, [_line(shop.rose, 1)], shop.meena, payment_method="Cash", paid_amount=200)
    s = run(notify.day_summary(db_module.state.db, shop.bid, date_key()))
    assert s["sales"] == 470 and s["by_method"]["Cash"] == 200 and s["by_method"]["Credit"] == 270
    assert "उधार ₹270" in notify.summary_message(s, "hi")[1]
