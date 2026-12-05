"""Credit and the customer's ledger (routers/ledger.py): a customer's entries newest first, a period's payments
(reports and exports), and the customers who owe money, most first."""


async def up(db):
    await db.customer_ledger.create_index([("business_id", 1), ("customer_id", 1), ("created_at", -1)],
                                          name="business_customer_created")
    await db.customer_ledger.create_index([("business_id", 1), ("type", 1), ("date_key", 1)], name="business_type_day")
    await db.customers.create_index([("business_id", 1), ("outstanding", -1)], name="business_outstanding",
                                    partialFilterExpression={"outstanding": {"$gt": 0}})
