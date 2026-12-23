"""An owner's email address (confirmed with an OTP) and resetting a forgotten password with an OTP sent there."""
import asyncio
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest

import auth
import db as db_module
import email_otp
import manage_users
from conftest import Shop, run
from routers import auth as auth_router
from settings import Settings, get_settings

PHONE, PASSWORD, EMAIL = "9811122334", "secret123", "suresh@example.com"


@pytest.fixture
def mails(monkeypatch):
    """Email switched on; what would be sent is collected as (to, purpose, code)."""
    sent = []

    async def deliver(to, purpose, code):
        sent.append((to, purpose, code))

    monkeypatch.setattr(get_settings(), "resend_api_key", "re_test")
    monkeypatch.setattr(get_settings(), "email_from", "Hara Hisaab <no-reply@example.com>")
    monkeypatch.setattr(email_otp, "deliver", deliver)
    return sent


def add_email(shop, mails, email=EMAIL):
    r = shop.post("/api/auth/email", {"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    r = shop.post("/api/auth/email/confirm", {"otp": mails[-1][2]})
    assert r.status_code == 200, r.text
    return r.json()


def forgot(client, phone=PHONE):
    return client.post("/api/auth/forgot", json={"phone": phone})


def reset(client, otp, password="newsecret1", phone=PHONE):
    return client.post("/api/auth/reset", json={"phone": phone, "otp": otp, "new_password": password})


def login(client, password, phone=PHONE):
    return client.post("/api/auth/login", json={"phone": phone, "password": password}).status_code


def other(code):
    return f"{(int(code) + 1) % 10**6:06d}"


def audited():
    return [e["action"] for e in run(db_module.get_db().audit_log.find({}, {"_id": 0}).to_list(500))]


def test_owner_adds_an_email_with_password_and_otp(client, mails):
    shop = Shop(client)
    assert shop.get("/api/auth/me").json()["email_prompt"] is True
    assert client.get("/api/config").json()["features"]["email_otp"] is True
    r = shop.post("/api/auth/email", {"email": EMAIL, "password": "wrong"})
    assert r.status_code == 400 and r.json()["code"] == "wrong_password" and not mails  # 400: a 401 logs the app out
    for bad in ("suresh", "a@b", "a b@example.com", "a@example.com, b@example.com", "<a@example.com>"):
        assert shop.post("/api/auth/email", {"email": bad, "password": PASSWORD}).status_code == 400, bad
    r = shop.post("/api/auth/email", {"email": " Suresh@Example.com ", "password": PASSWORD})
    assert r.json() == {"sent_to": EMAIL, "minutes": 15}
    to, purpose, code = mails[-1]
    assert (to, purpose, len(code)) == (EMAIL, "confirm", 6)
    assert shop.post("/api/auth/email/confirm", {"otp": other(code)}).json()["code"] == "wrong_otp"
    assert shop.get("/api/auth/me").json()["email"] is None  # nothing is saved before the OTP
    assert shop.post("/api/auth/email/confirm", {"otp": code}).json()["email"] == EMAIL
    me = shop.get("/api/auth/me").json()
    assert me["email"] == EMAIL and me["email_prompt"] is False
    assert shop.post("/api/auth/email/confirm", {"otp": code}).status_code == 400  # works once
    assert "auth.email_added" in audited()


def test_reset_sets_a_new_password_and_logs_out_other_phones(client, mails):
    shop = Shop(client)
    add_email(shop, mails)
    assert forgot(client).json() == {"status": "ok", "minutes": 15}
    to, purpose, code = mails[-1]
    assert (to, purpose) == (EMAIL, "reset")
    assert reset(client, code, "short").status_code == 400  # refused before the OTP is spent
    r = reset(client, code)
    assert r.status_code == 200, r.text
    assert r.json()["user"]["phone"] == "+919811122334"
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {r.json()['token']}"}).status_code == 200
    assert shop.get("/api/auth/me").status_code == 401
    assert login(client, PASSWORD) == 401 and login(client, "newsecret1") == 200
    assert reset(client, code, "another123").status_code == 400  # works once
    assert {"auth.reset_requested", "auth.password_reset"} <= set(audited())


def test_reset_ends_the_wait_after_wrong_passwords(client, mails):
    add_email(Shop(client), mails)
    for _ in range(auth.FREE_TRIES):
        login(client, "nope")
    assert login(client, PASSWORD) == 429
    forgot(client)
    assert reset(client, mails[-1][2]).status_code == 200
    assert login(client, "newsecret1") == 200


def test_forgot_answers_the_same_for_every_number(client, mails):
    shop = Shop(client)
    shop.worker()
    known = forgot(client)  # an owner without an email
    add_email(shop, mails)
    mails.clear()
    answers = [known, forgot(client, "9822233445"), forgot(client, "9999999999")]  # an employee, no account
    assert mails == []
    answers.append(forgot(client))
    assert len(mails) == 1
    assert {(a.status_code, a.text) for a in answers} == {(200, answers[0].text)}
    wrong = [reset(client, other(mails[-1][2]), phone=p) for p in (PHONE, "9822233445", "9999999999", "12")]
    assert {(a.status_code, a.text) for a in wrong} == {(400, wrong[0].text)}


def test_an_otp_dies_after_five_wrong_tries(client, mails):
    add_email(Shop(client), mails)
    forgot(client)
    code = mails[-1][2]
    for _ in range(email_otp.MAX_TRIES):
        assert reset(client, other(code)).status_code == 400
    assert reset(client, code).status_code == 400
    forgot(client)
    assert reset(client, mails[-1][2]).status_code == 200


def test_guesses_sent_at_once_cannot_pass_the_limit(client, mails):
    add_email(Shop(client), mails)
    forgot(client)
    code = mails[-1][2]
    db = db_module.get_db()
    uid = run(db.users.find_one({"role": "owner"}))["id"]

    async def guesses():
        return await asyncio.gather(*[email_otp.use(db, "reset", uid, other(code)) for _ in range(20)],
                                    return_exceptions=True)

    assert all(r.code == "wrong_otp" for r in run(guesses()))
    assert run(db.email_codes.find_one({"_id": f"reset:{uid}"}))["tries"] == email_otp.MAX_TRIES


def test_otps_expire_and_a_new_one_replaces_the_old(client, mails):
    add_email(Shop(client), mails)
    forgot(client)
    forgot(client)
    first, second = mails[-2][2], mails[-1][2]
    if first != second:
        assert reset(client, first).status_code == 400
    db = db_module.get_db()
    stored = run(db.email_codes.find_one({"_id": {"$regex": "^reset:"}}))
    assert second not in str(stored)  # only a hash is kept
    left = stored["expires_at"].replace(tzinfo=timezone.utc) - datetime.now(timezone.utc)
    assert timedelta(minutes=14) < left <= timedelta(minutes=15)
    run(db.email_codes.update_one({"_id": stored["_id"]}, {"$set": {"expires_at": datetime.now(timezone.utc)}}))
    assert reset(client, second).status_code == 400
    assert run(db.email_codes.index_information())["expires_at_1"]["expireAfterSeconds"] == 0


def test_a_confirm_otp_cannot_reset_and_a_changed_email_ends_open_resets(client, mails):
    shop = Shop(client)
    shop.post("/api/auth/email", {"email": EMAIL, "password": PASSWORD})
    assert reset(client, mails[-1][2]).status_code == 400
    shop.post("/api/auth/email/confirm", {"otp": mails[-1][2]})
    forgot(client)
    old = mails[-1][2]
    add_email(shop, mails, "new@example.com")
    assert reset(client, old).status_code == 400
    assert "auth.email_changed" in audited()


def test_employees_and_the_demo_shop_are_not_asked(client, mails):
    shop = Shop(client)
    _, wh = shop.worker()
    assert client.get("/api/auth/me", headers=wh).json()["email_prompt"] is False
    assert client.post("/api/auth/email", headers=wh, json={"email": EMAIL, "password": "482913"}).status_code == 403
    run(db_module.get_db().businesses.update_many({}, {"$set": {"demo": True}}))
    assert shop.get("/api/auth/me").json()["email_prompt"] is False


def test_otp_emails_are_limited(client, mails):
    shop = Shop(client)
    codes = [shop.post("/api/auth/email", {"email": EMAIL, "password": PASSWORD}).status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]
    assert [forgot(client, "9999999999").status_code for _ in range(6)] == [200] * 5 + [429]
    assert auth_router.EMAIL_RATE == "5/hour"


def test_a_mail_that_does_not_go_out_is_said_plainly(client, mails, monkeypatch):
    shop = Shop(client)

    async def down(*_):
        raise httpx.ConnectError("no route")

    monkeypatch.setattr(email_otp, "deliver", down)
    assert shop.post("/api/auth/email", {"email": EMAIL, "password": PASSWORD}).status_code == 503
    assert run(db_module.get_db().email_codes.count_documents({})) == 0


def test_email_switched_off(client):
    shop = Shop(client)
    assert client.get("/api/config").json()["features"]["email_otp"] is False
    assert shop.get("/api/auth/me").json()["email_prompt"] is False
    assert forgot(client).status_code == 503
    assert shop.post("/api/auth/email", {"email": EMAIL, "password": PASSWORD}).status_code == 503


def test_the_request_to_resend(monkeypatch):
    seen = []

    def answer(request):
        seen.append(request)
        return httpx.Response(200 if len(seen) == 1 else 422, json={"id": "x"})

    real = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(answer), **kw))
    monkeypatch.setattr(get_settings(), "resend_api_key", "re_test")
    monkeypatch.setattr(get_settings(), "email_from", "Hara Hisaab <no-reply@example.com>")
    asyncio.run(email_otp.deliver(EMAIL, "reset", "012345"))
    assert str(seen[0].url) == "https://api.resend.com/emails"
    assert seen[0].headers["Authorization"] == "Bearer re_test"
    body = json.loads(seen[0].content)
    assert body["to"] == [EMAIL] and body["from"].endswith("<no-reply@example.com>")
    assert "15 minutes" in body["text"] and "15 मिनट" in body["text"]
    assert body["text"].count("012345") == 2 and "012345" in body["subject"]
    with pytest.raises(httpx.HTTPStatusError):
        asyncio.run(email_otp.deliver(EMAIL, "reset", "012345"))


def test_key_and_sender_go_together(monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    with pytest.raises(ValueError, match="RESEND_API_KEY and EMAIL_FROM"):
        Settings(env="staging", auto_migrate=False)


def test_owner_reset_from_the_command_line(client, mails):
    shop = Shop(client)
    add_email(shop, mails)
    db = db_module.get_db()
    with pytest.raises(ValueError):
        run(manage_users.reset_owner(db, PHONE, "short"))
    with pytest.raises(LookupError):
        run(manage_users.reset_owner(db, "9999999999", "newsecret1"))
    run(manage_users.reset_owner(db, PHONE, "newsecret1"))
    assert shop.get("/api/auth/me").status_code == 401 and login(client, "newsecret1") == 200
    assert run(db.users.find_one({"role": "owner"}))["email"] is None
