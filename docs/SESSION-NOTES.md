# Hara Hisaab: where we are (session notes, updated 10 Nov 2026)

Hand-over notes so the next session can pick up without the old chat. No secrets here: keys and
passwords live only in the VM's `deploy/.env` and in EAS, and the owner enters them. The standing rules and
branch map are also in `CLAUDE.md` at the repo root.

## Start here (5 Dec 2026): production feedback round 2, on `prod-ready` and QA (`staging` a69f505)
Hand-over: docs/HANDOFF.md (state, next steps, how to work). Committed 8fb07b5 + 7b6e669 (+ a69f505 dnspython
security fix), pushed to `prod-ready` and `staging` on the owner's ask; QA deployed green; QA app build started
(Actions run 47540684022). Production (`main`) not updated. Checked: backend ruff + full pytest (509 passed on MongoDB 7 rs0),
app tsc / eslint (0 errors) / i18n (Hindi for every new text) / Node tests, and a local browser walkthrough of each
part (devserver on the local MongoDB replica set: the in-memory mongomock no longer starts with this pymongo).
- **A1 Decimals everywhere:** every unit takes decimals (1.5 pcs); stock, history, bill, PDF, WhatsApp keep them.
  Server: `units.check_quantity` removed (no more `whole_quantity`), `units.measured()` keeps item counting (10 pcs =
  10 items, 1.5 kg = 1 item), `units.qty_text()` prints up to 3 decimals. App: `wholeUnit` -> `measuredUnit` (label
  "per kg" only), `roundQty(n)` 3 decimals, decimal pads everywhere.
- **A2 "Add new item" on Check the order** (paper orders): replaces "Sell on this bill only" for a line with no product
  (stock permission); saves the product (opening stock default = the line's quantity, the written text as an other
  name) and the bill takes the quantity off. Employees without stock permission keep "Sell on this bill only".
- **B Credit (udhaar) + customer ledger:** `routers/ledger.py`, collection `customer_ledger` (migration 1103),
  `customers.outstanding`. Bills: method "Credit" (all on credit) or Cash/UPI/Card + `paid_amount` (part payment);
  bills keep `paid_amount`/`credit_amount`; cancel/correct take the credit back, all in the bill's transaction.
  Routes: GET /customers/outstanding, GET /customers/{id}/ledger, POST /customers/{id}/payments (Idempotency-Key,
  refuses more than owed), POST /customers/{id}/opening-balance (owner, until the first other entry). Reports: the
  paid part under its method, the credit part under "Credit" (rollups.method_parts; Orders filter Credit = every bill
  with a credit part); "payments" (received in the period); exports: Paid now / On credit columns, Payments sheet;
  shop export includes the ledger; daily summary shows Credit. App: Pay screen (Credit tile with a confirm, "Part
  payment, rest on credit"), bill screen and PDF ("PAID ₹200 (Cash) · ON CREDIT ₹270"), customer page (Owes, Add
  payment, Opening balance, Credit history), Customers > Who owes money, Reports (On credit, Payments received).
- **C Quotes:** the saved order is the customer's Quote (cart header "Quote", button "Create order"; a correction
  keeps "Order"); New order lists "Open quotes" (GET /orders/cart/open, all days; /today kept for older apps); quotes
  kept 30 days (KEEP_DAYS 30, migration 1104 changes the TTL index); "Share quote": WhatsApp text or a QUOTATION PDF
  (POST /orders/cart/quote.html from what is on the phone, valid 7 days, no stock taken). The bill empties the quote.
- **D WhatsApp Business:** More > WhatsApp app (WhatsApp / WhatsApp Business / Ask each time, kept on the phone;
  shown only on Android builds with the module); `src/whatsapp.ts` opens the chosen package with
  expo-intent-launcher (new native module) and falls back to the wa.me link; `plugins/whatsapp-queries.js` declares
  both packages. **D changes the runtime fingerprint: it needs new QA and production app builds (owner's go).**
  A-C alone are JavaScript + server: if they go out as an over-the-air update to build 5 first, commit D separately
  (package.json, yarn.lock, app.json plugin, plugins/, src/whatsapp.ts and its callers) so the OTA keeps build 5's
  fingerprint.
- **Release order (owner decides):** server first (staging, then main with approval; migrations 1103 and 1104 run on
  deploy), then the app. Bring the 3 earlier build-setting commits (9f6cd88, 6ab0ec5, f154c12) along.

## Earlier: 10 Nov 2026
- **Released, 10 Nov 2026 (owner's go, 13:42 IST):** `prod-ready` 550e93b pushed to `staging` and `main`. QA live
  13:51 IST (deploy green, /readyz ok, 68 routes incl. /orders/cart/today, /ai/scan-order, /reports/sales/export,
  401 without login); production live 13:53 IST after the owner's approval (deploy green, /readyz ok, the new routes
  answer 401 without login; production hides /openapi.json). QA app over-the-air update published 14:01 IST
  ("App update" run 42782080960, channel staging, Android runtime b82e178e = build 5, update group
  fcf5af22-221f-4f86-b9e4-80e9f731c71f). Next: the owner's phone test (QA-CHECKLIST G.0, G.7a-b, G.9, G.23-24, H.21a,
  I.11, E.20, M.4a).
- **QA feedback round 1 built, on `prod-ready` only (not on QA yet).** The owner tested the QA app (build 5) and
  asked for seven changes; all are in (section "QA feedback round 1" below): today's draft orders on New order, the
  scan screen's search at the top and a keyboard fix across the app, the app's own camera (straight to the crop
  screen), Match found without a quantity, no "pcs" on app screens, a WhatsApp hint line and bill link previews,
  Sales report export (Excel and CSV), Upload order details (a customer's order on paper), and plant names
  (Tulsi = Holy Basil, Genda = Marigold). Checked: backend ruff and the full pytest, app tsc / eslint / i18n /
  Node tests, a local browser walkthrough, and the app's runtime fingerprint is unchanged (b82e178e), so the app
  part reaches the installed QA app as an over-the-air update (no reinstall).
- **Waiting for the owner:** the go to push `staging` and `main` together (QA and production must keep the same
  server code for the move's copy command; production needs the owner's approval in GitHub), then the go for the
  OTA update to the QA app (Actions > App update, channel staging). The owner then tests on the phone: keyboard,
  camera, a paper order with the real Claude, WhatsApp to a phone that saved the shop's number.

## Earlier: 9 Nov 2026
- **QA app 1.2.0 built (10 Nov, 02:10 IST, owner's go):** Android 1.2.0 (versionCode 5), EAS build 6ccab331,
  from `prod-ready` 064c98d (app code as on `staging`; profile staging, "App build" workflow run 42685685343).
  APK: https://expo.dev/artifacts/eas/9p5hRB4Rf-Qmwksew5xHsyPoeoke1zVnT5TlPbkm1gc.apk . The first try (build 4,
  EAS 5d1e565a) stopped at "Configure expo-updates": the runtime fingerprint counted the Firebase file on the EAS
  server but not on the GitHub runner (file variables are not loaded there); `frontend/fingerprint.config.js` now
  leaves it out (064c98d). Firebase (google-services.json) is in this build: notifications can work once the FCM
  V1 key is in Expo credentials and PUSH_ENABLED=1 on QA.
- **Production released, 9 Nov.** `main` = `staging` = aad471f (QA updated 21:36 IST, production 23:5x IST).
  The first production attempt stopped at the migrations (0001's suppliers backfill: old single-shop purchases have
  no `business_id`), nothing swapped. The owner then saved the old data (`~/.nurserypos/old-prod/old-prod-2026-11-09
  .archive.gz`, 9 KB) and dropped production's `nurserypos` database (D15); the re-run applied 23 migrations on the
  empty database, healthy, `/readyz` 200, a rollback image was kept (ALLOW_NO_ROLLBACK was not needed). The "App
  build" button now exists (the workflow is on `main`). Next: the owner removes `ALLOW_NO_ROLLBACK=1`; the production
  app build (prod-apk, after the owner's go); the move evening (`docs/PROD-RELEASE.md`, D).
- CI on a Dependabot branch failed once by chance: `test_walk_visits_every_match_once_in_id_order` assumed generated
  ObjectIds rise with insertion order (a counter wrap broke that); fixed in 0867031 (prod-ready only).
- **Evening, 8 Nov: production release planned (owner approved).** Production gets this version, QA's data is
  copied into it exactly (pilot shops and the demo shop; "copy demo shop too"), the pilots move to the production
  app, builds come from `main`; sslip.io for now. The plan and the owner's steps: `docs/PROD-RELEASE.md`. Waiting
  for the owner's setup (A) and "release". Section "Production release tools" below.
- **9 Nov, setup A1 done on the VM:** production's `deploy/.env` made with `prod-env-from-qa.sh --keep-own-keys`
  (ENV=production, nurserypos / 8120, STORAGE_PREFIX=nurserypos, the sslip.io address, a new JWT_SECRET,
  ALLOW_NO_ROLLBACK=1). Production has its own Claude key and its own R2 bucket `hara-hisaab-prod` with a token
  for that bucket only; both checked on the VM (write/remove a test file, list models). No R2_PUBLIC_BUCKET on
  either side. The first try had stopped: QA's `.env` has no `ENV=` line (compose default staging); fixed in
  58933a6. Still open: A2 (GitHub environments, EXPO_TOKEN), A3 (EAS production variables), then "release".
- **Afternoon, 8 Nov:** plant detection made consistent and tied to the shop's stock, an "App build" button in
  GitHub Actions, a fix for reloaded web screens, and a full local browser test (sections "Plant detection",
  "Browser test before the QA build", "App build button", "Firebase file for notifications" below). Pushed to
  `prod-ready` and into `staging`: QA runs 8add06b since 07:15 UTC (deploy green, migration 0602 applied,
  /readyz 200, 65 routes, identify-plant answers 401 without login). The QA app build waits for the owner:
  EXPO_TOKEN in the GitHub `staging` environment, the default branch (see "App build button"), and their go.
- **Branch:** work on `prod-ready`. On 8 Nov the code review's fixes went in (776f980, see "Code review fixes"
  below), the owner connected GitHub, and `prod-ready` was pushed and fast-forwarded into `staging` (the owner
  asked for the QA update: "get the app back to QA updated with all fixes").
- **QA deploy, 8 Nov:** the first run (c45e477) stopped at its first compose call, before anything changed: Docker
  Compose refuses `pids_limit` next to `deploy.resources.limits` (fixed in 07c84aa: limits in
  `deploy.resources.limits.pids`). A rehearsal with real Docker in the cloud session then deployed the old QA
  commit (0f47049) with data, and updated it the way the VM does (old deploy.sh syncs and runs the new one); it
  found that `python rollups.py rebuild --touched-since <day>` always failed (argparse ran the empty `--since`
  default through the date check; fixed in d655670). The rehearsal then passed: old 1.1.0 login, old bill and
  stock intact, new bills continue the number series, retry key replays, Home totals right, MongoDB a replica set.
  Those two fixes were pushed to `prod-ready` and `staging` for the second QA deploy.
- **Second QA deploy (3187206):** stopped at its first step, before any change: the running web container's image
  was gone from Docker's image list ("No such image"). Reproduced with real Docker: with the containerd image store
  a prune removes an untagged image while its container keeps running, and `docker commit` then fails too.
  deploy.sh now keeps a rollback image when it can (tag, else commit); when it cannot, staging deploys without an
  automatic rollback and says so in the log ("WARNING: no rollback image"), production stops before any change
  (7159a08, 7613128; tests in test_ops.py). The third QA deploy carries these.
- **Third QA deploy (a09eb5c):** built the image on the VM, then skipped the settings/migrations step (`compose
  config | grep -q` under pipefail: SIGPIPE) and failed the swap (web `cpus: "2"` on the 1-CPU VM); it switched back
  to the old version by itself. Fixed: the service list is read whole; web CPUs are `WEB_CPUS` (default 1). The
  shared VM has **1 CPU**: no compose limit may exceed it. The fourth QA deploy carries these.
- **QA is live on `prod-ready` since 8 Nov 05:10 UTC (6040de2):** fourth deploy green. Settings checked, 22
  migrations applied, web and worker started, ready 3 times in a row, rollups rebuilt (14 shop-days, 7 shops),
  public /readyz 200 (mongo ok, storage ok). From outside: 65 routes, POST /api/purchases takes Idempotency-Key,
  /api/config min_app_version 1.1.0 (the QA phones keep working). The demo refresh cron works again (it reads
  compose.yaml, which is valid now).
- **Trivy (8 Nov):** CI's image scan failed since 4 Nov on Debian packages of the base image with fixes out (perl,
  openssl, apt, pcre2; every Python package was clean). The Dockerfile now installs Debian's security updates
  after FROM (checked locally: all six packages at the fixed versions). On `prod-ready` only; QA gets it with the
  next `staging` push.
- **Deploy rehearsal, for next time:** a bare clone of the repo as `origin`, its `staging` branch plus a
  smoke-only commit that sets `PIP_CERT` to the sandbox proxy's CA (the image build cannot reach PyPI otherwise;
  the VM needs nothing), a clone of it as `$HOME/Plant_Tech-staging` with a `deploy/.env` (PROJECT_NAME, a free
  HOST_PORT, JWT_SECRET, DB_NAME for the old version), then `HOME=<that home> bash .../deploy/deploy.sh staging`.
  The fake-docker tests (`tests/test_ops.py`) do not catch compose-file or CLI problems; this does.
- **Deployed:** QA runs `staging` as last pushed (before the testers' round); production runs the old `main`
  (19ca6f3). Checked for the QA deploy: the VM's old deploy.sh syncs and runs the new one; MongoDB keeps its
  volume and becomes a one-member replica set; the demo shop keeps its daily refresh (migration 1002); the
  settings check needs `JWT_SECRET` of 32+ characters in the VM's `deploy/.env` (else the deploy stops with
  nothing swapped).
- **Built:** the QA app is 1.1.0 (versionCode 2). The code is 1.2.0 (versionCode 3, new native modules), so the
  next QA step is a 1.2.0 build, not an OTA, and only after the owner's browser go.
- **Owner answers (8 Nov):**
  1. Fix the review findings and update QA: yes (done, waiting for the push).
  2. D1 domain: keep the sslip.io addresses for now (users never see the address). A production build then needs
     `ALLOW_IP_BACKEND_URL=1` in the EAS "production" environment (app.config.js refuses IP-like addresses
     without it). When a domain comes: `APP_BACKEND_URL` per GitHub Environment (eas-update.yml) and
     `EXPO_PUBLIC_BACKEND_URL` in EAS.
  3. D15 production data wipe: approved, "no issues". The owner runs it at the production release
     (QA-CHECKLIST R.2); Claude never deletes data.
  4. A high-level design (HLD) explainer was made for the owner (an artifact, not in the repo).
- **Still open:** bill correction owner-only (as built)?; Google Play developer account (personal or company; a
  personal one made after Nov 2023 needs a closed test with 12+ testers for 14 days before production, check
  Google's current rule); the other decisions D2-D14, D16, D17 in `docs/PRODUCTION-PLAN.md`.
- **Next:** the owner's browser test on QA (the owner's own browser app, localhost:8083,
  pointed at staging; Claude never types logins there), then the owner's go for the 1.2.0 QA build. Then the two
  overload changes (bills past the in-flight limit by a margin; a slow query answered apart from a pool wait),
  the k6 capacity test plan, and iOS preparation.
- **Cloud sessions:** no SSH to the VM. Set up as on 8 Nov: start `dockerd`, run `mongo:7.0` as replica set rs0
  (CLAUDE.md), a Python **3.12** venv with `pip install --require-hashes --no-deps -r requirements-dev.lock` (3.13
  is not what CI and the image use), and `npx yarn@1.22.22 install --frozen-lockfile` in `frontend/`. pytest's
  `-q` is already in pytest.ini: run `pytest -o addopts="" -q` to see the summary line.

## The project in one paragraph
**Hara Hisaab (हरा हिसाब)**, formerly NurseryPOS, is a multi-tenant point-of-sale app for plant nurseries.
- **App:** Expo SDK 57 (`frontend/`), version **1.1.0** (versionCode 2) since this session.
- **Backend:** FastAPI and MongoDB (`backend/`) on the shared Oracle VM behind Caddy.
- **Repo:** `nexoraconsulting001-art/Plant_Tech` (moved from `Shashank-Codes-bit/Plant_Tech`; git remote `plant_tech`; `origin` is the old udyanojha/Nzone).
- **Branches:** `staging` deploys to https://nurserypos-staging.140-238-251-141.sslip.io (port 8130, `~/Plant_Tech-staging`). Prod uses port 8120.
- **Deploy:** pushing `staging` runs the GitHub Actions deploy. It is live when the new endpoints appear in `/openapi.json`.
  - From Claude's sandbox the VM is only reachable through PowerShell (`Invoke-WebRequest`, TLS 1.2); Bash `curl`/`ssh` time out.

## Standing rules from the owner
- **No app builds or over-the-air updates** (QA, prod or dev) until the owner has tested in the browser and said go.
- **Shared VM:** never touch other sites, never `docker compose down -v`, never start another Caddy, keep ports localhost-only, and check `ss -ltn` first.
- **No permanent deletes of data by Claude.** The owner runs `~/nurserypos-wipe.sh` themselves.
- **Test logins only on localhost** against the local API, never typed into the browser against staging.
- **Demo customers' phone numbers are dummies.** Don't WhatsApp them.
- **Design:** must look classy, not cheap. No "…" cut-off text, no emoji, quiet branding.
- **Plan first** for big changes, then build.

## How to test
- **Local (safe for logins):**
  - **API:** `backend/tests/devserver.py` (launch config `nurserypos-api-local`, port 8001): in-memory Mongo, a fake Claude, demo owner 9000000009 (password in the launch config env). It needs a Python venv with `backend/requirements.txt` + `requirements-dev.txt`; the launch config's `runtimeExecutable` points at that venv's python, which lives in a session scratchpad, so a new session recreates the venv and updates the path.
  - **Fake Claude answers:** edit `fake_ai.json` in the dev folder the API prints at start (keys `plant`, `invoice`, `names`), e.g. `{"plant": {"kind": "other", ...}}` to try the laptop alert.
  - **Web:** `nurserypos-web-local` (port 8082).
  - **Photos in the browser:** the built-in browser can't pick files; a small JS hook on `HTMLInputElement.prototype.dispatchEvent` that answers the picker's click with a canvas-made JPEG works (see this session's transcript if needed).
- **Owner's browser test app:** `nurserypos-web-staging` at http://localhost:8083, pointed at the staging API.
  - **One web server at a time:** stop 8082 before starting 8083 and vice versa. Two web servers with `--clear` collide (EBUSY).
  - **Stale route types:** after adding route files, restart the dev server if `tsc` complains about typed routes.
- **Phone:** the QA APK, "Hara Hisaab QA" (`com.planteck.nurserypos.qa`, EAS profile `staging`, channel staging).
  - **Current QA build: 1.1.0 (versionCode 2), EAS build `50a49b3b-4d1f-442d-8da0-b49ddf364d04`, built 18 Oct 2026 from d37d61f** after the owner's browser go. APK: https://expo.dev/artifacts/eas/-5E0RBUTgsR_KA61vnKF033F5yPUIQ4OT78eih41k_w.apk (shared as a link; Expo keeps artifacts only for a limited time, so rebuild if it expires).
  - It installs over the old QA app and keeps the login (same app ID and keystore).
  - **OTA updates:** runtime is `appVersion`, so updates to channel `staging` now reach only 1.1.0 phones. Still no OTA or build without the owner's go.
  - **Since the push notifications commit (Nov) the app is 1.2.0 (versionCode 3):** it adds native modules, so its updates must never reach 1.1.0 phones. The next QA step is a 1.2.0 build, not an OTA.
  - **How to build:** `npx eas-cli@latest build --profile staging --platform android --non-interactive --no-wait` from `frontend/` (logged in as the owner's Expo account; run it from PowerShell, the Bash sandbox blocks network).
- **Backend tests:** pytest against a real MongoDB replica set (`MONGO_URL=mongodb://127.0.0.1:27117/?replicaSet=rs0`; transactions need one), run from Git Bash so `tests/test_ops.py` runs too. On `prod-ready`: 440 tests, 438 pass, 2 skipped (`RUN_BENCH=1`, real Redis). `ruff check .` clean.
- **App checks:** `npx tsc --noEmit`, `npx eslint app src` (warnings only, no errors) and `npm run i18n:check`. The package manager is yarn 1 (`npx yarn@1.22.22 add …`; `npx expo install` fails without yarn on PATH).

## Done this session (owner's 12-point feedback + supplier master; one commit per phase on `staging`)
1. **Setup "Add my products" / "Add an employee"** waited for nothing: tapping before the shop was saved bounced back into setup. Now dimmed until saved; `resetTo(router, href, then)` + `takePendingOpen()` in the tabs layout. (64025c2)
2. **Professional copy** across app and server; server messages with numbers come as `AppError` (`backend/errors.py`: English `detail` + `key`/`params`/`code`) so the app can translate them; `confirm.tsx` gained `choose()` and `notice()`. (c0f1539)
3. **Photo guardrails:** the AI first classifies a photo (plant / nursery product / bill / other). Add items and Add product refuse non-nursery items ("Not a nursery item") and bills ("Supplier bill detected" → Open supplier bill); Supplier bill refuses non-bills. Photos are uploaded only after acceptance. Whole-word product matching (`backend/search.py`); unchecked shop photos stay private until the admin approves; scans are refunded when Claude wasn't reached. (c9f6a58)
4. **Profit margin on cost (%)** in setup step 3 and Shop details (default 60); used for new products from supplier bills and as a tap-to-use suggestion in Add product. **Bill without GST** toggle (owner, GST shop only): same total, no GST lines; saved with the customer's order. (ad69490)
5. **In-app crop screen** for every photo (`src/components/crop-host.tsx`, `src/image-tools.ts`): only Retake / Use photo; product photos square, logos and bills free; photos shrunk to ≤1568 px on the phone. App version 1.1.0. (79c00bc)
6. **Suppliers + multi-page bills:** `suppliers` collection (match by GSTIN → phone → name without "M/s"/"Pvt Ltd"; fill missing details only; never duplicated), More → Suppliers list and detail; bills of up to 5 pages read in one call; different suppliers / bills / non-bill pages refused. Old purchases are linked on server start. (63c3f7f)
7. **Spacing and overlap:** every padding/gap on the theme scale, one `SearchBox`, compact `FilterChip`, Sheet `navigationBarTranslucent`, keyboard-aware new-customer form, Welcome top inset. (512ea9e)
8. **Search in any language:** `गुलाब`, `gulab`, `rose` all find Rose (translit + sound-alike matching, library Hindi names and aliases); Products tab searches on the server; new shop-made catalogue entries get Hindi/Hinglish names looked up in the background (`AI_ENRICH_NAMES`, not counted as scans); `backend/enrich_library.py` for existing ones. (2ccaf50)
9. **Hindi:** the owner approved the glossary (everyday shop Hindi with ऑर्डर, बिल, स्टॉक, प्रोडक्ट…). All 626 texts are in `frontend/src/locales/hi.json`, including the server's messages. More → Language and a toggle on Welcome; the choice is kept per phone; English is the default. Customer bills and the WhatsApp message stay English (`i18n.getFixedT("en")`). Text containing Devanagari gets 1.5x line height (`hindiRoom` in `theme.ts`). Suggested category names are translated; names a shop typed pass through.
   - **Keep it complete:** `npm run i18n:check` (frontend) fails on any text without a Hindi translation or with different `{{placeholders}}`; `--missing` prints the gaps as JSON. Run it before every commit that adds text.
10. Point 8 (saved orders per customer) was already done in 86c0b9e; nothing to build.

**Checked in the local browser:** onboarding race (slow network), laptop / bill / not-a-bill alerts, similar products on a new item, Bill without GST through to the printed bill, profit field and suggestion, crop screen (square and free, drag, Use photo), two-page bill → new supplier → Suppliers detail, chips fitting at 360 px, Hindi/Hinglish search.

**Owner's browser test:** passed on 18 Oct ("looks good"); the 1.1.0 QA APK was built the same day.

**Roadmap (2 Nov):** open issues first, then iOS live, then production and scale. See `docs/ROADMAP.md`; pricing tiers in `docs/TIERS-PLAN.md`.

## Testers' round (2 Nov 2026, on `staging`, not pushed until the owner's browser go)
Owner's answers: both addresses on the bill; WhatsApp on/off; several UPI IDs with a default, changeable before the QR;
owners may sell below stock with a warning, employees may not; push notifications and the daily summary for the owner only;
bills can be corrected for 7 days; decimals by product unit, never for plants.
- 0da049e units per product (pcs/bag/packet/tray whole; kg/g/litre/ml/metre decimals) and a typeable quantity everywhere.
- d7f3e21 selling below stock: owner warned (Found, cart, Pay) and the stock goes negative (`allow_short`, owner only on the server); employees blocked; Home "Sold below stock" card.
- 3df3276 customer address (billing form, Edit customer, printed under "Bill to"), New order from a customer.
- 4f8e071 "Send bill on WhatsApp" switch (on: WhatsApp opens after billing); `upi_ids` + `default_upi`, Change on the QR screen, UPI ID saved on the bill; old clients still get `upi_id`.
- 562536b correct/cancel within 7 days, **owner only** (one constant in `sales.py`): cancel + new linked number, stock and totals restored, reports skip Cancelled. The Pay screen says what to give back or collect.
- 386fd6d Home low-stock card, More → Notifications (owner), push via Expo (`PUSH_ENABLED`, off by default), daily summary loop (default 21:00 IST). Setup steps in `docs/PUSH-SETUP.md` (Firebase, owner does it).
- 163318b review fixes; app is now 1.2.0 (versionCode 3).
- Checked in the local browser on 2 Nov: 40 pcs typed, below-stock warnings and "Bill anyway", two UPI IDs and the QR picker, WhatsApp auto-open, Correct bill (INV-0424 → INV-0425), give-back amount, Notifications screen.
- Not checked yet: a phone (push needs Firebase + a 1.2.0 build), the employee view in the browser, Hindi on the new screens.

## Plant detection: consistent, and from the shop's own stock (8 Nov 2026)
Owner: "sometimes the model misbehaves while detection, make it constant; if the same exists in inventory it shall
be pulled or at least shown in recommended". Claude Sonnet 5.5 takes no `temperature` (a non-default value is a
400), so consistency comes from the request instead:
- **Claude chooses from the shop's stock:** each plant scan sends the shop's product names (sorted, botanical name
  in brackets; at most `MAX_STOCK_NAMES` 600) as a second system block after the fixed instructions, with the cache
  mark at its end (instructions + list are past the cache minimum, so a shop's scans within 5 minutes read it from
  cache). The answer has `stock_match` (a name copied from the list, or "") and `stock_alternatives` (up to 3).
- **Checked:** `routers/ai.py` uses `stock_match` only when it is really one of the shop's products (name_key,
  a copied bracket allowed); a made-up name is ignored and plain name matching (best_product) applies.
- **Other names:** Claude's names also go through the shop's search (catalog_search.find_products with
  `whole=True`: whole names only, in English, Hindi, Hinglish or a library alias), so "Gulab" recommends Rose but
  "Pot" does not recommend Pothos (typing in a search box still finds by the start of a name).
- **Answer:** `matched_product`, `recommended_products` (up to 4: Claude's alternatives, close names, search
  results; with a match they are the "not this one?" choices), and for older apps `similar_products` (only when
  nothing matched) and `matched_catalog_name`.
- **Same photo, same answer:** answers are remembered per shop by the photo's sha256 for `AI_PHOTO_CACHE_HOURS`
  (24; 0 = off; tests run with 0) in `ai_photo_answers` (TTL, migration 0602). A remembered answer uses no scan.
  Answers Claude could not give are not remembered.
- **App:** the scan result shows "Not this one? Other matches in your stock"; the not-found screen lists them
  under "Already in your products?"; Add product asks "This may be X, which you already have: Open X / Add as new"
  before making a second product. Hindi for every new text.
- **Cost:** about 1,500 more input tokens per scan for a shop with ~250 products (about $0.003 uncached, $0.0003
  from cache, at Sonnet 5.5's $2 / $0.20 per million).
- **Not done yet:** a consistency eval (20-30 of the owner's plant photos, 3 runs each, before and after). It needs
  the photos.

## Production release tools (8 Nov 2026, evening)
The owner: "no production currently, no users on it, all users are on QA ... make prod up and running and publish
builds from it; all the data on QA needs to be made on prod as it is". Answers: sslip.io for now, copy the demo
shop too, the move evening when the setup is done. Built and rehearsed (nothing live changed):
- `deploy/copy-qa-to-prod.sh` + `backend/env_copy.py`: the copy (RUNBOOK, "Copy QA into production"). Photo paths
  are stored whole with the folder (`<STORAGE_PREFIX>/shops/...`), so the photos are copied to production's folder
  (server-side inside R2 when both use the same keys) and every stored text under QA's folder is re-pointed
  (uploads, products, businesses, library...). Phones registered for notifications are QA-app ones: removed.
  Server addresses are not stored (bill links are made when shared), so nothing else changes.
- `deploy/prod-env-from-qa.sh`: production's `deploy/.env` from QA's (test: the result passes production's settings
  check). `deploy.sh`: `ALLOW_NO_ROLLBACK=1` for production's first deploy (QA's upgrade hit "no rollback image").
- `storage_client` / `env_copy`: `R2_ENDPOINT_URL` (another S3 address) for rehearsals only.
- Rehearsals with real Docker (two stacks, moto as S3, a demo shop and a pilot shop with a really uploaded photo):
  the copy twice (re-runnable, photos skipped), refusals change nothing; the old production version (19ca6f3,
  identical deploy files to QA's old one) upgraded on production settings (settings check, 22 migrations, rollups,
  `/readyz` with storage); then the dress rehearsal in the real order. Found and fixed: (1) docker compose exec
  read the piped "COPY" answer; (2) `docker compose start web worker` fails on stacks deploy.sh made ("missing
  dependency migrate"): now `up -d --no-build --no-deps` (RUNBOOK's restore had the same line); (3) the version
  check compares the backend tree, not the commit; (4) migration 0303 stopped on a product row without an id.
- Production app builds: GitHub `production` environment (approval, `EXPO_TOKEN`), EAS production variables
  `EXPO_PUBLIC_BACKEND_URL` and `ALLOW_IP_BACKEND_URL=1` (sslip.io by decision), Branch `main` in "App build".
- Checks: backend 465 passed, 2 skipped (+ the newest deploy test on its own), ruff clean.

## QA feedback round 1 (10 Nov 2026)
The owner's requests after testing QA app build 5 (plan approved; owner answers: WhatsApp link plain text on the
customer's phone; hide "pcs" only in the app, the printed bill keeps it; a paper order uses the paper's price,
else the shop's; everyone who sells sees all of today's drafts).
- **Today's draft orders** (`GET /api/orders/cart/today`, permission sell, index `business_saved_at`, migration
  1101): New order lists the saved orders started today (IST) and not billed, newest first, with items, total, who
  and when; tapping one opens it (`app/order/customer.tsx`). "Change customer" still shows recent customers.
- **Scan screen** (`app/order/scan.tsx`): the camera panel says "Tap to scan"; under it "Upload photo" and
  "Upload order details"; "Or search by product name" opens a search mode with the box at the top (also from
  Match found's "Not the right item? Search by name"). A photo of a bill offers "Read as order" (to Upload order
  details with that photo) or "Open supplier bill".
- **Keyboard:** list screens with a search (products, customers, orders, library) move with the keyboard and keep
  taps on results; categories and Add product use the keyboard-aware scroll view; bottom sheets use the keyboard
  library's KeyboardAvoidingView (React Native's did nothing on Android).
- **Camera** (`src/components/camera-host.tsx`, mounted in `app/_layout.tsx`): the app's own full-screen camera
  (expo-camera, in every build since the first) for every photo; the photo goes straight to the crop screen. Web
  keeps the file picker; if the camera can't start, the phone's camera app opens as before.
- **Match found:** no quantity stepper; "Add to order" adds 1 (again adds 1 more); quantity and price on the order
  screen. `unitLabel` (src/units.ts) hides "pcs" next to numbers on app screens.
- **WhatsApp:** WhatsApp shows a link from an unsaved number as plain text until the customer replies or saves it
  (its own rule); the messages now end with "Reply to this message or save this number to open the link." The bill
  page has Open Graph tags (shop and amount, bill number and date) for a link preview.
- **Sales report export:** `GET /api/reports/sales/export?range=&date=&format=xlsx|csv` (owner, audit-logged;
  XlsxWriter 3.3.1 added with hashes): Excel with Summary, Bills, Items; CSV of the bills (BOM, typed names never
  run as formulas). App: Export on Sales reports, then Share or Save to phone (`src/export-file.ts`, which the
  bill PDF's save now shares).
- **Upload order details** (`POST /api/ai/scan-order`, `app/order/paper.tsx`): up to 5 pages, one scan per page;
  Claude reads the lines with the shop's stock list; each line is matched like a plant scan (Claude's pick from the
  list, else every name of a product); review: change product (close matches, search, this bill only), quantity,
  price (the paper's, with the shop price crossed out on the order); employees can't add more than the stock.
  Timeout 180 s in the app. Fake Claude in `tests/devserver.py` has an "order" answer.
- **Plant names:** a richer name look-up (Hindi, Hinglish spellings, English and trade names, accepted and older
  botanical names) saved on the library entry (`aliases` up to 25, `names_version` 2); an hourly worker job
  (`library.refresh_names`, minute 17, setting `ai_enrich_names`, 40 entries a run, budget guard, 3 tries a day
  apart) looks up every entry; 70 starter plants with Hindi and Hinglish names (migration 1102); a shop entry whose
  botanical name equals another's is merged into it; products have "Other names" (up to 10, in the product form);
  the stock list sent to Claude carries a product's other names; matching uses every name of a product
  (`search.product_names`, `best_product`) in plant scans, supplier bills and paper orders.
- **Supplier bill selling price** (owner, 10 Nov, after round 1; answers: typed, no MRP reading; the same people as
  Edit product): each card on the bill's review has "Selling price ₹". A new item starts at cost plus the profit %
  and follows the cost until typed; a product already in the shop starts at its current price (`current_price`
  from `/ai/scan-invoice`), and a changed price becomes its price (`POST /purchases` sets `selling_price` on
  existing products; older apps send none and nothing changes). Browser check: Snake Plant ₹349 → ₹449 typed on
  the bill, a new item's ₹480 (cost 300 + 60%) followed the cost, then ₹599 typed and kept; both saved.
- **Browser walkthrough (local server, fake Claude, Playwright):** drafts listed and opened; search mode at the
  top (box at y 70, camera panel hidden); Match found without stepper; "Search by name" opens the search with the
  box focused; no "pcs" on the order; paper order: Gulab matched Rose, paper price 180 with "Shop price ~~199~~",
  an unmatched line sold on this bill only, the order total right; a paper price on a product already on the order
  replaces its price (found here and fixed); "This looks like a bill" opens the paper screen with the photo; CSV and
  Excel downloaded with the server's names; other names saved and searchable; the new screens in Hindi. Not
  covered by a browser: the camera, the keyboard on a phone, the real Claude, WhatsApp.

## Browser test before the QA build (8 Nov 2026)
Against a local server with exactly this code (backend/tests/devserver.py on a real MongoDB replica set via
`DEV_MONGO_URL`, fake Claude from /tmp/hara-hisaab-dev/fake_ai.json) and the web app, with Playwright (logins only
against the local API, as the rules say). Passed:
- Owner: Claude's pick from the stock list opens with "Not this one? Other matches in your stock"; tapping another
  swaps them; the same photo again gets the remembered answer even when Claude would now say otherwise; "Gulab"
  shows Rose under "Already in your products?"; a name Claude made up ("Golden Pothos XL") is ignored and the
  botanical name finds Money Plant; cart, Cash, bill INV-0414; Add product by photo asks "This may be Rose, which
  you already have: Open Rose / Add as new" and opens Rose; a botanical name match (Sansevieria) opens Snake Plant.
- Hindi: the scan result screen fully in Hindi (new heading included), no English left, no cut-off text.
- Employee (sell + customers only): no cost or profit, no "Add stock" on the scan result, own bill made, every tab
  opens without errors. Owner screens (orders, products, customers, more, reports, supplier bill, staff, library,
  notifications, shop) open without errors.
- Found and fixed on the way: (1) Claude's names went through the type-ahead search, so "Pot" recommended Pothos
  (test_identify_matches_whole_words_only caught it): `whole=True` above. (2) In the web version, reloading a
  screen (e.g. Sales reports) showed "Please log in": the screen asked the server before the saved login was read
  back. Requests now wait for that read (api.ts `waitForLogin`, started in auth.tsx as the app loads; Node test
  added). The phone app always starts on the screen that waits for the login, so phones were not affected.
  (3) The local server could not run on in-memory Mongo with the newest PyMongo (aggregate, bulk `sort`): six
  `aggregate` calls now go through `rollups.aggregate` (both drivers), and devserver.py takes `DEV_MONGO_URL` for a
  real replica set (a new `hh_dev_<time>` database each start).
- Not covered by a browser: the camera itself, push notifications, and the real Claude (the QA app is for that).

## Firebase file for notifications (8 Nov 2026)
The owner made the Firebase project `hara-hisab` and downloaded google-services.json with all three Android apps
(com.planteck.nurserypos, .qa and .dev). It is not in git (frontend/.gitignore): the owner adds it in EAS as the
file variable GOOGLE_SERVICES_JSON (Sensitive; environments preview and production), as in docs/PUSH-SETUP.md
step 4, and the FCM V1 service-account key per app in Expo credentials (step 5). An older download covers only the
production and .qa apps: use the one with all three.

## App build button (8 Nov 2026)
`.github/workflows/eas-build.yml` (Actions > App build > Run workflow): profile staging / production / prod-apk,
Android; the full CI runs first; the job runs in the GitHub Environment of the profile and needs the secret
`EXPO_TOKEN` there (expo.dev > Account settings > Access tokens). It waits for EAS and puts the build page and
download link in the run summary. Still only after the owner's go for that build.
- **Not usable yet (found 8 Nov):** GitHub offers "Run workflow" (and the API's dispatch) only for workflows that
  exist on the repository's default branch, which is `main` (production, not touched). The workflow is on
  `prod-ready` only, so GitHub does not list it. Fix by the owner: Settings > General > Default branch >
  `prod-ready` (deploys are unaffected: they follow pushes to `staging` and `main`; Dependabot already targets
  `staging`; CI's Monday scan then runs on `prod-ready`; CLAUDE.md's branch note changes with it). Or copy the
  workflow to `main` together with the production release.

## Code review fixes (8 Nov 2026, `prod-ready` 776f980)
A code review of everything production would get (`main...prod-ready`, 97 commits, ~31k lines of code) found 11
issues; 10 are fixed with tests, one is left by the owner's D1 answer.
- **Supplier bills never add stock twice:** POST /api/purchases takes an `Idempotency-Key` like bills (shared
  helpers in `backend/idempotency.py`, which bills use too); the same key answers with the saved supplier bill, a
  changed one is refused (409 `idempotency_mismatch`, `params.purchase_id`). The supplier-bill screen sends one key
  per bill and says when a try may or may not have been saved. 1.1.0 sends no key: unchanged.
- **Catalogue look-ups** for a supplier bill's new items run 8 at a time, once per name.
- **Job queue fails fast when Redis is down** (`backend/jobs.py`): one connection try with a 1 s limit, 3 s per
  enqueue, then 30 s of immediate `QueueDown`. Before, arq's pool tried 5 times a second apart, so a bill that
  crossed a low-stock line waited 5-10 s while Redis was down. A name look-up that cannot be queued no longer
  fails the product save.
- **Deploys find their image:** with `IMAGE_SOURCE=ghcr`, deploy.sh pulls `tree-<hash of backend/>` (then the
  commit tag); deploy.yml tags both. Before, a docs-only or app-only commit after a backend push made the
  production deploy fail. The swap now starts web and worker only (`--no-deps`), so migrate and data-owner no
  longer run twice per deploy.
- **Found by the QA deploy and its rehearsal:** compose.yaml's process limits (pids_limit) made Docker Compose refuse
  the project; `rollups.py rebuild --touched-since` always failed. Both fixed (07c84aa, d655670) with a test.
- **CSV exports** escape typed names a spreadsheet would run as a formula (`common.csv_text`; invoices.csv,
  GSTR-1 names and HSN descriptions).
- **Smaller:** PATCH /customers answers 409 (not 500) when another phone took the number a moment before; PUT
  /business answers 404 for an erased shop; erasing a shop also removes its `storage_usage` row and notification
  markers (`storage_client.delete_many`).
- **Left as it is (owner, D1):** eas-update.yml falls back to the sslip.io address for the production channel;
  revisit with the domain.
- **Checks on 8 Nov:** backend 450 passed, 2 skipped (12 new tests; ruff clean; shellcheck clean on deploy.sh);
  app tsc clean, eslint 0 errors, i18n 850 texts, Node tests 18/18. Not checked in a browser or on a phone yet.

## Production readiness and scale (Nov 2026, local branch `prod-ready`, not pushed)
Owner's ask: production-ready with standard tools, sized for 1000 nurseries x 200 bills a day (peak ~14 bills/s,
~250 requests/s). Branch `prod-ready` (from `staging`) holds the 14 work packages, the review fixes and the
load-test fixes; `docs/PRODUCTION-PLAN.md` has the full status, the owner decisions D1–D17 still open and the
cost by phase. Nothing is pushed, deployed or built.
- **Load test:** `loadtest/` (locust and k6, `seed.py` for 1000 shops). Laptop runs on 3 Nov after the fixes:
  1x had 0 errors and bills p95 520 ms; 3x shed load with fast 503 `busy` and recovered at once. A capacity number
  still needs k6 from a separate machine against staging-sized hardware.
- **App checks the way CI runs them:** `npx eslint app src`, and `tsc` with a stale `.expo/types/router.d.ts`
  moved aside; Node tests `node --test --experimental-transform-types tests/*.test.mjs scripts/test-paging.mjs`.

## Open items for next session
1. **Phone checks on the 1.1.0 QA APK** (the owner is installing it): QA sections O (crop: dragging, photos taken sideways come out upright, back button), I.11–I.13 (bottom buttons, sheets, keyboard), M.6–M.11 (bill pages taken one after another with the camera), S (suppliers) and T (Hindi; especially T.7, no clipped vowel marks at the largest font). Fix whatever the owner reports.
2. **Do not move to production yet** (owner, 18 Oct). `main` stays on 19ca6f3 (the old single-shop version); no merge of `staging` into `main` until the owner says so.
3. **Staging backfill of catalogue names:** `docker compose exec web python enrich_library.py --limit 50` in `~/Plant_Tech-staging` (one small AI call per shop-made entry). Not run yet.
4. **Login-wait fix (still waiting for the owner's OK).** After a page reload, a screen opened by direct link (e.g. `/more/shop`) can query before the saved login is read and spin or show "Please log in". Proposed fix: render the root `<Stack/>` only once `useAuth().ready` is true (`app/_layout.tsx`).
5. **Welcome page and brand polish:** owner picks A / B / C on the design canvas (https://claude.ai/artifact/JNyyF5Zo4hHZAezhMRRwED, version 12), then build (see previous notes in git history).
6. **Plant identification upgrade:** research done, no code (Opus with higher effort, top 3 answers, match against the shop's own photos, optional Pl@ntNet).
7. **Production release:** only when the owner asks (QA-CHECKLIST section R). Prod still runs the old single-shop version.

## Demo shop
- **Account:** owner 9654346434 on staging (also the admin), "Green House" shop. It has 25 plants, 15 products, 45 customers and ~400 orders.
- **Daily refresh:** a cron job runs at 00:00 UTC (5:30 am IST) with `deploy/demo-refresh.sh staging 9654346434`. It moves all dates forward so the newest day is always today, and refuses to run on non-demo shops.
