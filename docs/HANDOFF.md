# Hara Hisaab: hand-over for the next chat (5 Dec 2026, production rows updated 16 Dec)

Servers: currently only one, `personal-vm` (Oracle, 140.238.251.141). Production, QA and the owner's other apps all run on it.

Read this first, then `CLAUDE.md` (standing rules, branches, shared VM, checks) and `docs/SESSION-NOTES.md` (history).
No secrets here: keys live only in the VM's `deploy/.env`, GitHub environments and EAS, and the owner enters them.

## 1. Where everything stands
| What | State |
|---|---|
| `prod-ready` (work branch) | a69f505 + this hand-over commit. Holds everything below. |
| `staging` (QA server, https://api-qa.harahisab.in since 23 Dec; before it https://nurserypos-staging.140-238-251-141.sslip.io, which still answers) | a69f505, deployed 5 Dec ~16:00 IST, green, /readyz ok, new routes answer 401 without login. Migrations 1103 (credit ledger) and 1104 (quotes 30 days) ran. |
| `main` (production, https://nurserypos.140-238-251-141.sslip.io) | **368888a, released 14 Dec 2026** (round 2 + App overview; Backend deploy approved, healthy 20:47 IST). Runs from `~/harahisaab-prod` after the rename (16 Dec check). |
| QA app | New QA build **1.2.0 (versionCode 6)** made 5 Dec 22:19 IST from `staging` a69f505, profile `staging` (Actions run 47540684022, EAS build 38321871-29c6-40c6-9c5c-bce2064feade). APK: https://expo.dev/artifacts/eas/xzE_YfvSghzjafJhPxkWQ3uI9f4Er-bSNFbMD4a00TM.apk (Expo keeps artifacts for a limited time). Has all of round 2 incl. WhatsApp Business. |
| Production app | App build on `main` 368888a finished 14 Dec 22:06 IST (round 2). Before it: 1.2.0 (5), EAS build 74a3ea6b. |
| CI | All green on a69f505 (tests, app checks, dependency audit, image scan, secret scan). |

## 2. What round 2 is (production feedback, plan approved 5 Dec)
Commits on `prod-ready`/`staging`:
- **8fb07b5** decimals, Add new item, credit ledger, quotes, WhatsApp app setting (JavaScript + server; keeps the
  app's runtime fingerprint, so it could go as an over-the-air update to build 5 on its own).
- **7b6e669** WhatsApp Business native part: `expo-intent-launcher` + `plugins/whatsapp-queries.js` (changes the
  fingerprint: needs new app builds; that is why the QA build was made).
- **a69f505** dnspython 2.9.2 (CVE-2026-128089, CI scans had failed on it; not caused by round 2).

Features (details in SESSION-NOTES "Start here (5 Dec 2026)"):
1. **Decimals everywhere**: 1.5 of any unit incl. pieces; stock/history/bill/PDF/WhatsApp keep up to 3 decimals.
   Item count: pieces add their quantity, kg/litre/metre count 1. Server `units.py` (`measured`, `qty_text`), app
   `src/units.ts` (`measuredUnit`, `roundQty`).
2. **"Add new item" on Check the order** (paper orders, `app/order/paper.tsx` `NewItem`): saves the product with an
   opening stock (default the line's quantity), the bill takes it off. No stock permission: "Sell on this bill only".
3. **Credit (udhaar) + customer ledger**: `backend/routers/ledger.py`, collection `customer_ledger`,
   `customers.outstanding`. Bills: `payment_method` "Credit" or Cash/UPI/Card + `paid_amount` (part payment); bills
   keep `paid_amount`/`credit_amount`; cancel/correct reverse the credit in the bill's transaction. Payments with
   Idempotency-Key, never more than owed; opening balance (owner, until another entry exists). Reports/rollups: paid
   part under its method, credit part under "Credit"; "payments" received; exports: Paid now / On credit + Payments
   sheet. App: Pay screen (Credit tile, "Part payment, rest on credit"), bill, customer page (`src/components/
   customer-credit.tsx`), Customers > Who owes money (`app/customers/outstanding.tsx`), Reports.
4. **Quotes**: saved order = the customer's quote; cart "Quote · n items", "Create order", "Share quote" (WhatsApp
   text or QUOTATION PDF via POST `/api/orders/cart/quote.html`, valid 7 days); New order "Open quotes" (GET
   `/api/orders/cart/open`); kept 30 days (`carts.KEEP_DAYS`, migration 1104).
5. **WhatsApp Business**: More > WhatsApp app (WhatsApp / WhatsApp Business / Ask each time, per phone);
   `src/whatsapp.ts` opens the chosen package via the native module, else the wa.me link. Shown only on Android
   builds that have the module (the new QA build).

Tests: backend 509 passed / 2 skipped (new `tests/test_credit.py`, `tests/test_quotes.py`, updated
`test_units.py`); app tsc, eslint 0 errors, i18n 0 missing (Hindi for all new text), Node tests 19/19; local browser
walkthroughs (screens shared in chat).

## 3. Next steps
1. **Owner:** install the new QA APK (link in section 1) and test on the phone: decimals (sell 1.5 pcs),
   Add new item on a paper order, credit (part payment, Credit, Add payment, Who owes money, opening balance), quotes
   (Share quote PDF and WhatsApp, Create order, Open quotes), More > WhatsApp app with WhatsApp Business installed.
   Use the demo shop or test customers on QA (QA also holds a copy of the pilot shops' real customers: never message
   them, no destructive tests).
2. **Production release (owner's go, not 18:00-21:30 IST):** push `prod-ready` to `main` (production deploy waits
   for the owner's approval in GitHub > Actions > Backend deploy > Review deployments). Check /readyz and that
   GET /api/customers/abc/ledger answers 401 (404 means round 2 is not there; `/api/customers/outstanding` is no
   test: round 1's `/{customer_id}` route answers it with 401 too). Then the production app: GitHub > Actions > App build, branch `main`,
   profile `prod-apk` (approval in the production environment), share the APK. Pushes to `staging`/`main` from a
   cloud session were once blocked by the session's safety check; on 5 Dec the `staging` push went through.
3. Update `docs/SESSION-NOTES.md` and `docs/QA-CHECKLIST.md` (new rows for round 2) after the owner's test.

## 4. Open items from earlier
- Done (owner confirmed 5 Dec 2026): the QA -> production data copy (`~/Plant_Tech/deploy/copy-qa-to-prod.sh` on
  the VM, docs/PROD-RELEASE.md step D) and the production demo cron line
  `2 0 * * * bash /home/ubuntu/Plant_Tech/deploy/demo-refresh.sh prod 9654346434 >> /home/ubuntu/nurserypos-demo-prod.log 2>&1`.
- Web app (owner asked to discuss before any change; no decision yet).
- The owner wanted a branch from `staging` with a context file to work on features separately (`context.md`); the
  copy written earlier lived in a cloud scratchpad and is gone: this file replaces it.
- VM login (owner's Windows PowerShell): `ssh -i "$env:USERPROFILE\.ssh\oracle-svc-agent.key" ubuntu@140.238.251.141`.
  Claude has no SSH; deploys go through GitHub Actions.

## 5. How to work in a fresh cloud container
- MongoDB (replica set, as CI):
  `docker run -d --name mongo -p 127.0.0.1:27017:27017 mongo:7.0 --replSet rs0 --bind_ip_all`, then
  `docker exec mongo mongosh --quiet --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'`.
  If Docker says it isn't running (the container restarts now and then), start `dockerd` in the background, then
  `docker start mongo`.
- Backend: Python 3.12 venv, `pip install --require-hashes --no-deps -r backend/requirements-dev.lock`, `ruff check .`,
  `MONGO_URL='mongodb://127.0.0.1:27017/?replicaSet=rs0' python -m pytest -q` (prints only dots with -q; add
  `-o addopts=""` to see the count).
- App: `npx yarn@1.22.22 install --frozen-lockfile`; checks in CLAUDE.md. Add packages with `npx expo install <pkg>`
  (never pass extra flags after `--`: on 5 Dec `-- --frozen-lockfile=false` installed a package named "false").
- Local browser test: `DEV_MONGO_URL='mongodb://127.0.0.1:27017/?replicaSet=rs0' DEV_DEMO_PASSWORD=<any> python
  backend/tests/devserver.py` (port 8001; the in-memory mongomock no longer starts with this pymongo, so use the real
  local MongoDB; each start makes a new hh_dev_<time> database) and
  `EXPO_PUBLIC_BACKEND_URL=http://localhost:8001 npx expo start --web --port 8082` in `frontend/`. Demo owner
  9000000009. Playwright (pre-installed) drives it; fake Claude answers in `/tmp/hara-hisaab-dev/fake_ai.json`.
- Runtime fingerprint: `npx expo-updates fingerprint:generate --platform android` in `frontend/`; compare a change
  against the previous commit in the same folder (a copy in another folder hashes differently). The QA build 5
  runtime was b82e178e as computed by EAS in CI.
- Commit attribution lines: see the system's instructions; never put model names in commits.
