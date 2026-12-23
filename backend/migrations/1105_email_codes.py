"""OTPs sent by email (email_otp.py): MongoDB removes them once they have expired, and finds a login's open ones."""


async def up(db):
    await db.email_codes.create_index("expires_at", expireAfterSeconds=0)
    await db.email_codes.create_index("user_id")
