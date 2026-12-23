"""One-time passwords (OTPs) sent by email: to confirm an owner's email address, and to reset a forgotten password.

Mail goes out through Resend (https://resend.com/docs/api-reference/emails/send-email). RESEND_API_KEY and
EMAIL_FROM switch it on; without both, nothing is sent and the app hides everything that needs it.

`email_codes` holds at most one open OTP per login and purpose (_id = "<purpose>:<user id>"), so asking again ends
the one before. Only a keyed hash of the OTP is stored. It works once, for CODE_MINUTES, and dies after MAX_TRIES
wrong tries; each try is counted before the OTP is compared, so tries sent in parallel cannot pass the limit.
MongoDB removes old ones itself (TTL index, migration 1105).
"""
import hashlib
import hmac
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

import httpx

import auth
from errors import AppError
from settings import get_settings

log = logging.getLogger(__name__)

SEND_URL = "https://api.resend.com/emails"
SEND_TIMEOUT = 8  # seconds; the app itself gives up after 10
CODE_MINUTES = 10
MAX_TRIES = 5
CONFIRM, RESET = "confirm", "reset"  # purposes

_EMAIL = re.compile(r"[^@\s<>,;:\"()\[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}")


def enabled() -> bool:
    return get_settings().email_enabled


def normalize_email(value: str) -> str | None:
    email = value.strip().lower()
    return email if len(email) <= 254 and _EMAIL.fullmatch(email) else None


def wrong_code() -> AppError:
    """One answer for a wrong, used, expired or never sent OTP, so it does not tell which numbers have an account."""
    return AppError(400, "This OTP is incorrect or has expired. Please check it or ask for a new one.", code="wrong_otp")


def _hash(key: str, code: str) -> str:
    return hmac.new(auth._secret().encode(), f"{key}:{code}".encode(), hashlib.sha256).hexdigest()


def new_code() -> str:
    return f"{secrets.randbelow(10**6):06d}"


async def issue(db, purpose: str, user: dict, email: str) -> str:
    """A new OTP for this login and purpose; the one before stops working."""
    key, code = f"{purpose}:{user['id']}", new_code()
    await db.email_codes.replace_one({"_id": key}, {
        "business_id": user["business_id"], "user_id": user["id"], "email": email, "hash": _hash(key, code), "tries": 0,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=CODE_MINUTES)}, upsert=True)
    return code


async def use(db, purpose: str, user_id: str, code: str) -> str:
    """Spend the OTP; returns the email address it was sent to. Raises wrong_code() for anything else."""
    key = f"{purpose}:{user_id}"
    doc = await db.email_codes.find_one_and_update(
        {"_id": key, "tries": {"$lt": MAX_TRIES}, "expires_at": {"$gt": datetime.now(timezone.utc)}},
        {"$inc": {"tries": 1}})
    if not doc or not hmac.compare_digest(doc["hash"], _hash(key, code.strip())):
        raise wrong_code()
    if not (await db.email_codes.delete_one({"_id": key, "hash": doc["hash"]})).deleted_count:
        raise wrong_code()  # the same OTP sent twice at once: the other one used it
    return doc["email"]


async def forget(db, user_id: str):
    """End every open OTP of this login (its password or email address changed)."""
    await db.email_codes.delete_many({"user_id": user_id})


def message(purpose: str, code: str) -> dict:
    """Subject and plain text, in English and Hindi: the server does not know which language the owner reads."""
    if purpose == RESET:
        en, hi = "Use this OTP to set a new password in Hara Hisaab", "हरा हिसाब में नया पासवर्ड बनाने के लिए यह OTP डालें"
    else:
        en, hi = "Use this OTP to confirm your email in Hara Hisaab", "हरा हिसाब में अपना ईमेल पक्का करने के लिए यह OTP डालें"
    return {"subject": f"{code} is your Hara Hisaab OTP", "text": (
        f"{en}:\n\n{code}\n\nIt works for {CODE_MINUTES} minutes. Do not share it with anyone. "
        f"If you did not ask for it, you can ignore this email.\n\n"
        f"{hi}:\n\n{code}\n\nयह {CODE_MINUTES} मिनट तक चलेगा। इसे किसी को न बताएँ। "
        f"अगर आपने इसे नहीं माँगा था, तो इस ईमेल को अनदेखा करें।\n")}


async def deliver(to: str, purpose: str, code: str):
    """Hand the mail to Resend; raises httpx.HTTPError when it was not accepted. Tests replace this."""
    s = get_settings()
    async with httpx.AsyncClient(timeout=SEND_TIMEOUT) as client:
        r = await client.post(SEND_URL, headers={"Authorization": f"Bearer {s.resend_api_key}"},
                              json={"from": s.email_from, "to": [to], **message(purpose, code)})
        r.raise_for_status()


async def send(db, purpose: str, user: dict, email: str) -> bool:
    """Make an OTP and mail it. False (and logged, without the address or the OTP) when the mail did not go out."""
    code = await issue(db, purpose, user, email)
    try:
        await deliver(email, purpose, code)
        return True
    except httpx.HTTPError as e:
        status = e.response.status_code if isinstance(e, httpx.HTTPStatusError) else type(e).__name__
        log.error("OTP email (%s) for user %s was not sent: %s", purpose, user["id"], status)
        await db.email_codes.delete_one({"_id": f"{purpose}:{user['id']}"})
        return False
