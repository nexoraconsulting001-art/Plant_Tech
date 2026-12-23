# Test catalogue: what is checked before every release

The owner's rule (13 Dec 2026): **every release runs every test below; every new feature adds its own tests here and
in code, so the list only grows.** A failing test stops the release; the person releasing reads the report and
either fixes it or releases anyway with a reason (`.github/workflows/deploy.yml`, "Release anyway"). Every run emails
the Nexora address: passed or failed, with QA or PRODUCTION in the subject.

Three layers:

| Layer | What | Where | Runs |
|---|---|---|---|
| Server tests | the server's rules: bills, GST, stock, credit, roles, exports... | `backend/tests/test_*.py` (pytest) | every push and before every release |
| Screen tests | a robot taps through the app's web build like a tester | `e2e/tests/*.spec.ts` (Playwright) | every push and before every release |
| Phone checklist | what only a real phone shows: WhatsApp, camera, printing | this file, section 3 (manual) | testers, in the QA app after each QA release |

Screen tests run against the local test server (`backend/tests/devserver.py`: a fresh database, the demo shop
"Green House", a fake Claude), never against QA or production.

## Adding a feature

1. Add rows here: the next free ID in the area (or a new area), one line in plain words per case.
2. Write the test with the ID at the start of its name: `test("BILL-05 ...")` in `e2e/tests/`, or a server test.
3. `node e2e/check-catalogue.mjs` (also in CI) fails when a screen test ID here has no test, or a test has no row.
4. The release note says how many tests there are now ("Tests: 482 -> 495").

## 1. Screen tests (`e2e/tests/`)

| ID | Case | File |
|---|---|---|
| AUTH-01 | A new owner signs up, sets up the shop (name, address, billing, categories) and reaches the home screen | auth.spec.ts |
| AUTH-02 | The owner logs in with phone and password | auth.spec.ts |
| AUTH-03 | A wrong password is refused; the owner stays on the login screen | auth.spec.ts |
| AUTH-04 | The owner logs out from More and lands on the welcome screen | auth.spec.ts |
| EMAIL-01 | Sign-up needs an email; a wrong OTP is refused, a mistyped address can be changed, and the right OTP opens the shop setup | email.spec.ts |
| EMAIL-02 | A forgotten password is reset with the OTP from the email, and both new-password fields can be shown and hidden; the old password then fails and the new one works | email.spec.ts |
| EMAIL-03 | An owner without a saved email is asked on the home screen (Later asks again next time) and adds it with password and OTP | email.spec.ts |
| EMAIL-04 | The owner sees the saved email in Shop details and changes it | email.spec.ts |
| BILL-01 | A cash bill for a new customer is saved, shows as paid, with the order's total | billing.spec.ts |
| BILL-02 | A decimal quantity (1.5) is kept on the order and on the bill, total 1.5 times the price | billing.spec.ts |
| BILL-03 | A bill with two items adds both to the total | billing.spec.ts |
| BILL-04 | A saved bill appears in the Orders list | billing.spec.ts |
| BILL-05 | An item's discount in rupees comes off its whole line, then the order's percentage; the bill shows both and the same total | billing.spec.ts |
| BILL-06 | An item keeps its discount until the item is no longer worth more than it, then it is removed and says so | billing.spec.ts |
| BILL-07 | A discount as big as the item's value is refused; the order can't go to payment until it is put right | billing.spec.ts |
| CREDIT-01 | A bill put fully on credit shows the whole amount on credit | credit.spec.ts |
| CREDIT-02 | A part payment (100 now) keeps the rest on credit | credit.spec.ts |
| QUOTE-01 | An order left unpaid is kept and shows under open quotes on New order | quotes-admin.spec.ts |
| QUOTE-02 | A quote's item discount and order percentage are still there when it is opened again | quotes-admin.spec.ts |
| ADMIN-01 | An app admin opens App overview from More > Admin tools and sees shops, bills and sales | quotes-admin.spec.ts |
| ADMIN-02 | App overview leaves the demo shop out of its totals and says so; the shop list still shows it, marked | quotes-admin.spec.ts |
| ADMIN-03 | A shop's page shows its order value in rupees for each day: 7 days, then all 30 | quotes-admin.spec.ts |
| MENU-01 | The owner's More menu is short: reports, suppliers and bills, employees, shop details, settings, language, log out; no admin row for a shop owner | menu.spec.ts |
| MENU-02 | Suppliers and bills opens the supplier list, with Add supplier bill on top | menu.spec.ts |
| MENU-03 | Settings holds notifications, change password and Delete account, and each opens | menu.spec.ts |
| MENU-04 | Categories open from Shop details | menu.spec.ts |
| MENU-05 | An employee's Me menu has only settings, language and log out, plus sales reports when the owner allows it; Settings shows no notifications | menu.spec.ts |
| MENU-06 | Privacy policy and Terms of use show as links at the bottom of More | menu.spec.ts |
| WEBAPP-01 | The web app's page carries the Home Screen name, icon, manifest and full-screen (iPhone) tags | webapp.spec.ts |
| WEBAPP-02 | The web app's manifest opens it full screen, and its icons are served | webapp.spec.ts |

## 2. Server tests (`backend/tests/`, 464 tests on 13 Dec 2026)

Grouped by file in the report. The main areas:

| Area | Files |
|---|---|
| Sign up, login, roles | test_auth, test_email_otp, test_roles_and_tenancy, test_account |
| Bills and GST | test_discounts, test_sales, test_sale_txn, test_gst, test_units, test_short_stock, test_bill_correction, test_idempotency, test_app_billing_contract |
| Credit and customers | test_credit, test_customers |
| Orders and quotes | test_quotes, test_carts_today, test_paper_orders |
| Products, stock, suppliers | test_products_library, test_purchases_suppliers, test_suppliers_stats, test_search, test_search_hot_path, test_plant_names |
| Reports and exports | test_reports, test_report_export, test_exports |
| App overview | test_admin_overview |
| Payments and WhatsApp | test_upi_whatsapp |
| Notifications | test_notifications |
| AI (scans) | test_ai, test_ai_files |
| Photos | test_files |
| Platform and operations | test_platform, test_app_platform, test_ops, test_overload, test_worker_wiring, test_migration_scale, test_log_tracebacks, test_fast_json, test_env_copy, test_demo_data, test_loadtest_seed |

## 3. Phone checklist (manual, testers in the QA app)

| ID | Case |
|---|---|
| PHONE-01 | A bill opens in WhatsApp with the bill link (and in WhatsApp Business when chosen under More > Settings > WhatsApp app) |
| PHONE-02 | A quote shares on WhatsApp and as a QUOTATION PDF |
| PHONE-03 | The camera scans a plant and finds it in stock |
| PHONE-04 | A paper order photo is read; "Add new item" saves a missing item with opening stock |
| PHONE-05 | A supplier bill photo adds stock |
| PHONE-06 | The bill PDF downloads and prints |
| PHONE-07 | The UPI QR shows on a UPI bill and the amount is right |
| PHONE-08 | The app updates itself after a release (close and open twice) and keeps the login |
| PHONE-09 | iPhone web app: Safari > Share > Add to Home Screen shows the Hara Hisaab icon; it opens full screen, clear of the notch and home bar |
| PHONE-10 | iPhone web app: a report export downloads from the Home Screen app, and a bill opens for printing |
| PHONE-11 | Sign up with a real email: the OTP arrives within a minute, in the inbox and not in spam, and is accepted |
| PHONE-12 | Forgot password on the login screen: the OTP arrives by email, the new password works, and the owner's other phone is logged out |
