# Hara Hisaab runbook

What to do, step by step, for deploys, rollbacks, backups and restores, incidents, secret rotation and scaling.
Server layout and first-time setup: [deploy/README.md](../deploy/README.md). The plan behind it:
[docs/PRODUCTION-PLAN.md](PRODUCTION-PLAN.md). Times are UTC on the VM and in logs; India is UTC+5:30.

| | Production | Staging (QA) |
|---|---|---|
| Branch / GitHub Environment | `main` / `production` (approval needed) | `staging` / `staging` |
| API | `PUBLIC_URL` variable, today https://nurserypos.140-238-251-141.sslip.io | https://api-qa.harahisab.in (since 23 Dec 2026; the old https://nurserypos-staging.140-238-251-141.sslip.io still answers, for older QA apps and bill links); web app https://app-qa.harahisab.in |
| On the VM | `~/harahisaab-prod`, port 8120, project `harahisaab-prod` (before the rename: `~/Plant_Tech`, `nurserypos`) | `~/harahisaab-staging`, port 8130, project `harahisaab-staging` (before: `~/Plant_Tech-staging`, `nurserypos-staging`) |
| Deploy log | `~/.harahisaab/prod/deploy.log` | `~/.harahisaab/staging/deploy.log` |

Service targets (decision D13, to confirm): 99.9% monthly uptime, p95 bill save under 500 ms.
On call: _name and phone to be filled in by the owner_ (paged by the uptime monitor).

---

## 1. Deploy

### Normal path
1. Pull request into `staging`; CI must be green ("CI result": lint, tests on a real replica set, pip-audit, Trivy,
   gitleaks, app checks). Merge.
2. The push to `staging` deploys staging by itself (`.github/workflows/deploy.yml`). Watch the run; it ends with the
   public `/health` and `/readyz` check.
3. QA on the "Hara Hisaab QA" app (`docs/QA-CHECKLIST.md`), including the 1.1.0 regression run for any
   [COMPAT 1.1.0] package.
4. Merge `staging` into `main`. The workflow builds `ghcr.io/<owner>/hara-hisaab-api:<sha>` (arm64), then waits in
   the `production` environment. The reviewer approves in the run's page; only then does the VM deploy.
5. After a production deploy: open Sentry (new errors for this release), the uptime monitor, and make one test bill
   in the owner's shop.

Avoid deploying production during the evening rush (18:00-21:30 India time) unless it is a fix for that rush.

### What the VM does (`deploy/deploy.sh <staging|prod>`)
sync the checkout -> build (or pull from GHCR when `.env` has `IMAGE_SOURCE=ghcr`) -> `python -m settings` ->
`python -m migrations up` (old version still serving) -> swap `web` and `worker` -> `/readyz` 200 three times in a
row within 90 s -> otherwise the previous image goes back by itself and the run fails. After a good swap, if a version
without daily rollups served bills meanwhile (see "Daily rollups" below), it rebuilds them for the days concerned.
During the swap the API is down for a few seconds; Caddy holds requests for up to 30 s (`lb_try_duration` in
`deploy/Caddyfile.snippet`) so the app sees a slow request, not an error. Zero-gap deploys need two API instances
behind the load balancer (scaling step 3).

### Rules for migrations (so a rollback is always possible)
- Expand, then contract: add fields, collections and indexes in release N; stop using old ones in N; remove them in
  N+1 or later. Never rename or delete in the same release that stops using it.
- A migration is idempotent and safe to run while the previous version is serving.
- A unique index on existing data: the migration first finds and fixes duplicates, then builds the index.

### By hand on the VM
```bash
~/harahisaab-staging/deploy/deploy.sh staging          # or ~/harahisaab-prod/deploy/deploy.sh prod
tail -n 20 ~/.harahisaab/staging/deploy.log
```

### Daily rollups (`REPORTS_FROM_ROLLUPS`)
Home's today card, the Orders totals, the sales report and the 9 pm summary read `daily_sales` and
`daily_item_sales` when `REPORTS_FROM_ROLLUPS=1`. Every bill of this version updates them, but a version without
`backend/rollups.py` (the one before WP-2) does not. Such a version serves bills while the first deploy migrates, and
again after a rollback to it. `deploy.sh` notes the first such day in `~/.harahisaab/<target>/rollups-stale-since`.
After the next good swap it runs `python rollups.py rebuild --touched-since <that day>`. That rebuilds every shop's
days from that day minus 7 (bills can be corrected for 7 days) and then deletes the note. If the rebuild fails, the
deploy still keeps the new version but exits 1, and the next deploy tries again. To run it by hand:
```bash
cd ~/harahisaab-prod/deploy
docker compose run --rm --no-deps migrate python rollups.py rebuild --touched-since "$(cat ~/.harahisaab/prod/rollups-stale-since)"
rm ~/.harahisaab/prod/rollups-stale-since
docker compose run --rm --no-deps migrate python rollups.py rebuild   # every day of every shop (slow; always safe)
```
A full rebuild takes about 20 ms per shop-day on an idle MongoDB (a year of 1000 shops: about 2 hours one by one;
it runs 8 shops side by side). It has no time limit on the whole run, only per step (10 minutes to find a shop's
days, 60 s for each day). It logs every 50 shops. A shop that fails is logged with the command that repeats it
(`python rollups.py rebuild --business <id>`); the other shops go on, and the run exits 1 at the end.
Rebuilding is safe while the app is billing. Until the first rebuild after the first deploy of WP-2 has worked, keep
`REPORTS_FROM_ROLLUPS` off (the reports then read the bills).

### App admins
Admin rights (the shared picture library) are a flag on the login. Migration 0801 sets it once for the numbers in
`ADMIN_PHONES` that already have a login. On a new database, or for a new admin, the person signs up in the app
first, and then:
```bash
cd ~/harahisaab-prod/deploy
docker compose run --rm --no-deps migrate python -m manage_users admin grant <phone>
docker compose run --rm --no-deps migrate python -m manage_users admin list
```

### OTP emails (owners: confirming an email, forgotten password)
Off until `RESEND_API_KEY` and `EMAIL_FROM` are both set in `deploy/.env`; the app then shows the email steps by itself.
1. In Resend (https://resend.com/domains) add the domain, enter the DNS records it shows at the domain's registrar, and
   wait until the domain says Verified.
2. Create an API key with "Sending access" only, one per server. Enter it and
   `EMAIL_FROM=Hara Hisaab <no-reply@harahisab.in>` in that server's `deploy/.env`, then deploy (QA first).
3. Test with a real address: PHONE-11 and PHONE-12 in `docs/TEST-CATALOGUE.md`.

No email arrives: look at the address in Resend > Emails, then `docker compose logs web | grep "OTP email"`. The free
plan stops at 100 emails a day.

An owner who has no saved email, or lost it: check by phone that it is really the owner, then set a new password for
them (typed, never shown), and tell them to change it after logging in:
```bash
cd ~/harahisaab-prod/deploy
docker compose run --rm --no-deps migrate python -m manage_users owner-reset <phone>
```

### One-time GitHub setup (owner)
- Settings > Environments > `production`: Required reviewers = the owner; Deployment branches = `main` only.
  Without this the production job runs with no approval.
- Settings > Branches: protect `main` and `staging`; require the "CI result" check and a pull request for `main`.
- Settings > Code security: Dependabot alerts and security updates on; secret scanning and push protection on.
- Variables (Settings > Secrets and variables > Actions > Variables), all optional until the domain exists:
  `PUBLIC_URL` (per environment), `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`, `STAGING_IMAGE_SOURCE=ghcr`,
  `APP_BACKEND_URL` (per environment, for app updates).
- Secrets: `NURSERYPOS_DEPLOY_KEY` (exists), `EXPO_TOKEN` (per environment, only for the "App update" workflow).

### App releases
- Binaries: `eas build` as in `docs/SESSION-NOTES.md`, only after the owner's go.
- Over-the-air updates: only from Actions > "App update" (`.github/workflows/eas-update.yml`), never from a laptop.
  An update reaches only phones whose app version matches `frontend/app.json` (the 1.1.0 QA build never gets 1.2.x
  code).

### Copy QA into production (one time, the pilots' move)
`deploy/copy-qa-to-prod.sh` (run on the VM from production's checkout, after QA and production run the same server
code): pauses both, backs up both databases to `~/.harahisaab/copies/<time>/`, replaces production's database with
QA's, copies QA's R2 photos into production's folder and re-points the copied records (`backend/env_copy.py`),
removes QA-app phones from notifications, compares every collection's record count, and starts both again (QA also
after a failure). It refuses: different server code, a wrong `ENV` on either side, a shared photo folder, a
database other than the VM's own, a running demo refresh. Production's settings for its first deploy come from
QA's with `deploy/prod-env-from-qa.sh`. The whole plan, with the owner's steps: `docs/PROD-RELEASE.md`.

### Renaming nurserypos to harahisaab (one time, owner's go 6 Dec 2026; done: QA 6 Dec, production 14 Dec)
Folders `~/Plant_Tech-staging` -> `~/harahisaab-staging` and `~/Plant_Tech` -> `~/harahisaab-prod`, projects
`nurserypos-staging` -> `harahisaab-staging` and `nurserypos` -> `harahisaab-prod`, state `~/.nurserypos/<target>`
-> `~/.harahisaab/<target>`. The data volumes keep their names (`VOLUME_PREFIX` in `deploy/.env`): nothing is
copied. The web addresses, the port, the photo folder (`STORAGE_PREFIX`) and the Caddy site files stay as they
are. The scripts use the old folder while only the old one exists, so a deploy works before and after.

QA first, then production; production needs these deploy files on `main` first. Per target (QA shown; production:
`Plant_Tech`, `harahisaab-prod`, `nurserypos`, `prod`), downtime about a minute:
```
cd ~/Plant_Tech-staging/deploy && grep -q VOLUME_PREFIX compose.yaml   # the new deploy files are here
./backup.sh || true                                                     # a fresh dump first
docker compose stop                                                     # old project (stop, never down)
cp -p .env .env.before-rename
sed -i 's/^PROJECT_NAME=.*/PROJECT_NAME=harahisaab-staging/' .env && echo VOLUME_PREFIX=nurserypos-staging >> .env
for t in latest rollback; do docker tag nurserypos-staging-api:$t harahisaab-staging-api:$t; done
mv ~/Plant_Tech-staging ~/harahisaab-staging
mkdir -p ~/.harahisaab && mv ~/.nurserypos/staging ~/.harahisaab/staging
cd ~/harahisaab-staging/deploy && docker compose up -d --no-build      # same version, new name, same data
curl -s 127.0.0.1:8130/readyz
docker compose -p nurserypos-staging rm -f                              # the old, stopped containers only
```
Then the cron lines (section 3, One-time setup, step 6), then move the old name's job results
(`/var/lib/cron-status/<old app>__*.prom`) to `/var/lib/cron-status/retired-<date>/` so Grafana stops alerting on
them, and, once, the deploy key's forced command:
`install -m 755 ~/harahisaab-staging/deploy/ci-deploy ~/bin/harahisaab-ci-deploy` and in `~/.ssh/authorized_keys`
`command="/home/ubuntu/bin/harahisaab-ci-deploy"` (copy the file first). Back: `docker compose stop`, move the
folder and the state back, `.env.before-rename` back to `.env`, `docker compose up -d --no-build` in the old folder.

---

## 2. Rollback

**Automatic:** a deploy whose new version does not get ready puts the old image back and fails the run. Read why in
the run log and `docker compose logs --tail 100 web`.

**By hand, the image** (the code was ready but is wrong):
```bash
~/harahisaab-prod/deploy/deploy.sh prod rollback              # the image that ran before the last deploy
docker image ls harahisaab-prod-api                      # images kept: :latest, :rollback and the last four commits
~/harahisaab-prod/deploy/deploy.sh prod rollback <commit sha> # any of those
```
The checkout stays on the new commit, so the next push deploys again: revert the bad commit on `main` (pull
request) as the follow-up. A rollback to an image from before the worker (no `worker.py`) starts `web` alone. A
rollback to an image from before the daily rollups notes the day, and the next deploy rebuilds them (section 1,
Daily rollups). Over SSH with the deploy key: `ssh ... ubuntu@<vm> "prod rollback"` (once the new
`ci-deploy` is installed).

**The data** (a migration or a bug damaged data): rolling the image back does not undo data changes. Decide with the
owner between fixing forward (a script or migration that repairs the rows) and a restore (section 4). A restore
loses every bill since the backup, so fixing forward is almost always better.

---

## 3. Backups

Until the database moves to Atlas (whose continuous backup with point-in-time restore replaces this section):
`deploy/backup.sh` runs nightly from cron, dumps MongoDB at one consistent point in time (`--oplog`), encrypts it
with [age](https://github.com/FiloSottile/age) on the way to disk, copies it to a bucket outside the VM with
[rclone](https://rclone.org), checks the copy and pings a heartbeat.

**Without encryption (the owner's choice on 6 Dec 2026, while there are few test users):** skip steps 1 and 2's
`age` parts and set `BACKUP_UNENCRYPTED=1` in `deploy/.env` (with `BACKUP_RCLONE_REMOTE`). The plain gzip dump
(`.archive.gz` + `.sha256`) is uploaded instead; only the bucket's access key protects it, so keep that token
limited to the backup bucket. Restore: `docker compose exec -T mongo mongorestore --archive --gzip --oplogReplay
--drop < backups/<file>.archive.gz`. Adding keys later needs no other change: a set `BACKUP_AGE_RECIPIENTS_FILE` wins.

### One-time setup
1. **Key pair, on the owner's laptop (not the VM):** `age-keygen -o hara-hisaab-backup.agekey`. Keep the file in the
   password manager and one offline copy. The line `# public key: age1...` is the recipient.
2. **On the VM:** `sudo apt install age rclone`; put the public key in `~/.config/hara-hisaab/backup-recipients.txt`;
   set `BACKUP_AGE_RECIPIENTS_FILE=/home/ubuntu/.config/hara-hisaab/backup-recipients.txt` in `deploy/.env`.
3. **Bucket:** a separate bucket only for backups (Cloudflare R2 `hara-hisaab-backups`, or Backblaze B2). Lifecycle
   rule: delete after 35 days. B2 or AWS: turn on Object Lock (compliance mode, 35 days) so a stolen VM key cannot
   delete backups. R2: an API token with Object Read & Write on that one bucket only.
4. **rclone remote:** `rclone config` -> new remote `r2-backup`, type `s3`, provider `Cloudflare`, the token's keys,
   endpoint `https://<account id>.r2.cloudflarestorage.com`, `no_check_bucket = true` and `no_head = true`, and no
   `acl` line. Ubuntu's rclone 1.60 gets "501 NotImplemented" from R2 on the check after each upload without
   `no_head` (set up 7 Dec 2026, the owner typed the keys). Set
   `BACKUP_RCLONE_REMOTE=r2-backup:hara-hisaab-backups/prod` (staging: `.../staging`).
5. **Heartbeat:** a heartbeat monitor in Better Stack or Healthchecks.io expecting one ping a day with a 2 h grace
   period; `BACKUP_HEARTBEAT_URL` = its URL, `BACKUP_HEARTBEAT_FAIL_URL` = its `/fail` URL.
6. **Cron** (re-add after rebuilding a VM; cron jobs are not in git):
   ```
   0 2 * * * /home/ubuntu/harahisaab-prod/deploy/backup.sh >> /home/ubuntu/harahisaab-prod/deploy/backup.log 2>&1
   30 2 * * * /home/ubuntu/harahisaab-staging/deploy/backup.sh >> /home/ubuntu/harahisaab-staging/deploy/backup.log 2>&1
   0 0 * * * bash /home/ubuntu/harahisaab-staging/deploy/demo-refresh.sh staging 9654346434 >> /home/ubuntu/harahisaab-demo-staging.log 2>&1
   2 0 * * * bash /home/ubuntu/harahisaab-prod/deploy/demo-refresh.sh prod 9654346434 >> /home/ubuntu/harahisaab-demo-prod.log 2>&1
   ```
7. Run `deploy/backup.sh` once by hand and check: a `.age` file in `deploy/backups/`, the same file in the bucket,
   the heartbeat green.

Photos: production keeps them in R2 (11 nines durability); a copy to a second provider is a worker job (WP-5).
Staging photos on local disk are not backed up.

### Restore drill (monthly, and after any change to backup.sh)
On a laptop or scratch VM with docker, age and rclone (and the rclone remote configured read-only):
```bash
deploy/restore-drill.sh --identity ~/keys/hara-hisaab-backup.agekey --remote r2-backup:hara-hisaab-backups/prod
```
It fetches the newest backup, checks its sha256, decrypts it into a throwaway `mongo:7.0` container, replays the
oplog, prints row counts and the newest bill's time, and removes the container. Pass = exit 0, counts look right,
newest bill is from the evening before. Add its `drill:` line to the log below.

**Drill log**

| Date | Backup | Size | Fetch | Restore | Total | Who | Notes |
|---|---|---|---|---|---|---|---|
| _first drill pending_ | | | | | | | Run after the one-time setup above; the scripts are tested for syntax and logic only (no docker/age on the build machine). Expected for today's data (well under 1 GB): about 1-3 min in total. |

---

## 4. Restore (for real)

Restoring replaces the database with the backup: every bill since then is lost from the app (the shops' paper and
WhatsApp copies still exist). Only with the owner's decision, and announce it first.

**Self-hosted MongoDB (compose):**
```bash
cd ~/harahisaab-prod/deploy
docker compose stop web worker                     # nothing writes while restoring (Caddy shows 503)
./backup.sh                                        # a last backup of the current state, whatever it is
# copy the chosen .age file and the private key to the VM for this step only, then:
age -d -i /tmp/restore.agekey backups/<file>.age | docker compose exec -T mongo mongorestore --archive --gzip --oplogReplay --drop
shred -u /tmp/restore.agekey
docker compose up -d --no-build --no-deps web worker && curl -s 127.0.0.1:8120/readyz   # `start` fails: no migrate container
```
Check: log in as a test shop, open today's bills and the dashboard. Then write down what was lost (from the last
backup's time to the restore) and tell the affected shops.

**Atlas:** Cluster > Backup > Restore > point in time (pick the minute before the damage) into a **new** cluster,
check it, then point `MONGO_URL` in `deploy/.env` at it and run `deploy.sh prod`. Never restore over the live
cluster without a fresh snapshot.

**Losing the whole VM:** new VM -> docker, Caddy (snippet), the deploy user and keys (deploy/README.md, First
deploy) -> restore the latest backup as above (or point at Atlas) -> cron jobs (section 3) -> DNS / Cloudflare.

---

## 5. Incidents

### First 10 minutes
1. **Is it down for everyone?** `curl -s https://<api>/readyz` and the uptime monitor. `{"checks":{"mongo":"down"}}`
   or `"storage":"down"` says which part.
2. **Did something just change?** The last deploy (`tail ~/.harahisaab/prod/deploy.log`, Actions). If the trouble
   started with it: roll back first (section 2), investigate after.
3. **Errors:** Sentry for the release; `docker compose logs --since 15m web | grep '"level": "error"'`.
4. **Resources:** `docker compose ps`, `docker stats --no-stream`, `df -h`, `free -h`. Other sites on the shared VM
   use the same disk and memory.
5. **Tell people:** a line on the status page / the shops' WhatsApp group: what is affected, next update time.

Severity: **S1** billing down or wrong totals for any shop -> everything else stops; **S2** a feature down (photos,
AI scans, WhatsApp links, push); **S3** slow or cosmetic.

### Playbooks
- **API not ready, Mongo down:** `docker compose logs --tail 50 mongo`; disk full is the usual cause (`df -h`; old
  images `docker image prune`, old backups in `deploy/backups/`). `docker compose up -d mongo`, then wait for
  `readyz`. Never `down -v`.
- **Slow bills (p95 over 500 ms):** `/metrics` per route; Atlas Performance Advisor / `db.currentOp()` for
  collection scans; the job queue length in Redis (`docker compose exec redis redis-cli zcard arq:queue`, the arq default queue).
  Short-term relief: more API workers (`WEB_CONCURRENCY`, section 7).
- **AI scans failing:** Anthropic status page; the shop gets its scan refunded when Claude was not reached. A cost
  spike: the workspace spend limit is the hard stop (decision D4); lower `AI_DAILY_LIMIT` and redeploy.
- **Photos failing:** `readyz` storage check; R2 status; the R2 token may have been rotated (section 6).
- **A secret leaked** (in a commit, a log, a chat): rotate it at once (section 6), then check its provider's logs
  for use. gitleaks in CI blocks new ones; a leaked one stays in git history, so rotation is the fix, not a rewrite.
- **Abuse / traffic spike:** Cloudflare WAF rate-limit rules on `/api/auth/*` and `/i/*`; the app's own limits
  (ratelimit.py) need Redis up.

### Afterwards
A short write-up within two days (what happened, impact in shops and minutes, why, what changes), kept in
`docs/incidents/`. Turn each "what changes" into an issue.

---

## 6. Rotating secrets

Rotate once a year, when someone with access leaves, and at once after a leak. Values live only in `deploy/.env`
on the VM, GitHub secrets and the providers' consoles; never in git or chat.

| Secret | Where | How | Effect |
|---|---|---|---|
| `JWT_SECRET` | `deploy/.env` | `openssl rand -hex 32`, edit `.env`, `deploy.sh prod` | **Everyone is logged out** (owners log in again; 1.1.0 phones too). Do it in a quiet hour and tell shops first. To log out just one person instead: a password change through the app raises their `token_version`. |
| `ANTHROPIC_API_KEY` | `.env` | Console: create the new key in the same workspace, put it in `.env`, `deploy.sh`, then delete the old key | none |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | `.env` | Cloudflare: new API token (Object Read & Write, the photos bucket only), `.env`, `deploy.sh`, check `/readyz`, revoke the old one | none |
| MongoDB password (Atlas) | `MONGO_URL` in `.env` | Atlas: add a second database user, switch `MONGO_URL`, `deploy.sh`, delete the old user | none |
| Deploy key `NURSERYPOS_DEPLOY_KEY` | GitHub secret + VM `authorized_keys` | `ssh-keygen -t ed25519 -f nurserypos_deploy_new`; add the new public key with the same `command=` line; update the GitHub secret; push a no-op to staging; remove the old line | none |
| `EXPO_ACCESS_TOKEN`, `EXPO_TOKEN` | `.env`, GitHub environments | expo.dev: new robot token, replace, revoke the old | none |
| `GOOGLE_CLIENT_IDS` | `.env` | Only if the OAuth client is deleted; IDs are not secret | |
| `SENTRY_DSN`, `METRICS_TOKEN` | `.env` | Sentry: new client key, then disable the old; `METRICS_TOKEN`: new value in `.env` and the scraper | none |
| Backup age key | laptop / password manager; public key on the VM | New pair; new public key in the recipients file (keep the old private key until the last backup made with it has expired, 35 days) | none |
| rclone token | `~/.config/rclone/rclone.conf` on the VM | New R2/B2 key for the backup bucket, `rclone config update r2-backup ...`, run `backup.sh`, revoke the old | none |
| GHCR pull token | `docker login ghcr.io` on the VM | New fine-grained token (read:packages), `docker login` again | none |

---

## 7. Scaling steps

Measure first: run the load test (`loadtest/README.md`) before and after each step and log it below. Move to the
next step on these triggers, not on guesses.

| Step | When | What |
|---|---|---|
| 1. Dedicated production VM | Before the first paying shop | Oracle A1 4 OCPU / 24 GB (decision D3). API, worker and Redis as compose services; `WEB_CONCURRENCY=4`; Caddy with the snippet; staging stays on the shared VM. |
| 2. Atlas | Before the first paying shop | M10 in Mumbai with continuous backup; `MONGO_URL` to it; stop the mongo service; this backup section becomes the Atlas one. |
| 3. Second API VM + Cloudflare Load Balancing | p95 bill over 300 ms at the busiest hour, CPU over 60% for 15 min, or 100 shops | Same compose without mongo, pointing at Atlas and a managed Redis; Cloudflare LB with `/readyz` health checks; deploy one VM at a time (rolling, no gap). |
| 4. Bigger Atlas tier | Atlas cache dirty over 5%, reads from disk climbing, or connections over 60% | M10 -> M20 -> M30 (about 400-600 shops) -> M40 (1000). Online, no downtime. |
| 5. Worker on its own VM | Queue length not returning to zero, or the worker's CPU disturbing the API | 1-2 OCPU; exactly one worker (the scheduled jobs must not run twice). |
| 6. Third API VM | 1000 shops, or step 3's triggers again | Any two VMs carry the design peak; the third covers deploys and failures. |

Connections: `WEB_CONCURRENCY x MONGO_MAX_POOL_SIZE x VMs` must stay well under the Atlas tier's limit
(M10: 1500, M30: 3000); 3 VMs x 4 workers x 25 = 300.

**Overload protection** (`backend/overload.py`). A saturated API refuses work at once instead of queueing it:
- Each worker works on at most `MAX_IN_FLIGHT` requests at once (default 0 = twice `MONGO_MAX_POOL_SIZE`, so 50).
  One more gets **503 `busy`** with `Retry-After: 2` before any route code runs. `/livez`, `/readyz`, `/health` and
  `/metrics` are never refused, so a busy worker is not taken out of the pool or restarted for being busy. The AI
  routes (`/api/ai/...`) are not counted either: they wait for Claude without a database connection, and
  `AI_MAX_CONCURRENCY` limits them.
- `/readyz` answers 200 with `"mongo": "busy"` when every pooled connection stayed in use for its 2 s check. MongoDB
  is there and the requests get fast 503s; only no primary or no answer at all is `"down"` (503, Caddy takes the API
  out and holds requests for up to 30 s).
- A database call that cannot finish within `MONGO_TIMEOUT_MS` (5 s, including the wait for a pooled connection;
  PyMongo ignores `waitQueueTimeoutMS` when it is set) or cannot reach a primary gets **503 `db_busy`**, logged as one
  `database busy:` warning line, without a traceback. A transaction's tries, retries included, get 10 s (twice the
  limit; the app stops waiting for an answer then). A try that runs out of time is aborted on MongoDB at once, so
  it doesn't hold the shop's invoice counter until MongoDB drops it 60 s later.
- The app (the next build, and OTA updates to 1.2.0 phones; not 1.1.0) sends a 503 again twice, after `Retry-After`
  plus a random part. A bill keeps its Idempotency-Key, so a retry never bills twice. Older apps show the message
  ("The server is busy. Please try again in a few seconds.") and the worker taps again.
- What to watch: the share of 503s per route in `/metrics`, and `busy: N requests in flight` lines (at most one per
  worker every 10 s). A few in a burst are the protection working. Steady 503 `busy` means the API needs more
  workers or VMs (steps 1, 3 and 6 above). Steady `db_busy` with the API's CPU low means MongoDB is the limit (step 4).
- Raise `MAX_IN_FLIGHT` only together with `MONGO_MAX_POOL_SIZE`. Above twice the pool, requests only wait longer
  for a connection.

**Capacity log**

| Date | Commit | Server | Run | Bills/s reached | p95 POST /invoices | Errors | Notes |
|---|---|---|---|---|---|---|---|
| 2026-11-02 | prod-ready + WP-11 | laptop, 1 uvicorn process | locust smoke, 2 bills/s target | 1.84 | 520 ms | 0% | proves the scripts only; not a capacity number |
| 2026-11-03 | prod-ready 877286b | laptop, 8 logical CPUs shared by MongoDB, 4 uvicorn workers and locust; 1000 shops | locust MULT=1 (14 bills/s), then 3x | 14 at 1x | 840 ms at 1x (p50 160 ms) | 0% at 1x | 3x saturated the laptop at ~300-460 req/s and showed the overload failures fixed the same day (loadtest/README.md); not a capacity number |
