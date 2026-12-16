# Post-QA release checklist (written 14 Dec 2026)

Run this top to bottom once the team's QA test of round 2 + App overview (QA app build 6) is signed off, and only
on the owner's go. It turns `docs/RELEASE-DEC-2026.md` into ticks; every command below comes from that file,
`docs/RUNBOOK.md`, `deploy/` or `.github/workflows/`. Times in IST. Not between 18:00 and 21:30.

Production when written: `main` at aecbef5 (round 1), folder `~/Plant_Tech`, project `nurserypos`, port 8120,
https://nurserypos.140-238-251-141.sslip.io. Release: `main` fast-forwards to `prod-ready` (no merge).

**Done 14 Dec 2026:** `main` = 368888a, production runs from `~/harahisaab-prod` (checked 16 Dec). For the next
release, copy this file and update the folder names. Servers: currently only `personal-vm`.

## 1. QA sign-off (before anything touches production)
- [ ] Every tester's issue from the QA round is fixed on `prod-ready`, deployed to QA (`staging`) and re-tested.
      Nothing open that blocks billing, stock, credit or reports.
- [ ] Phone checklist PHONE-01 to PHONE-08 (`docs/TEST-CATALOGUE.md`, section 3) ticked in the QA app,
      including WhatsApp Business (PHONE-01) and quotes (PHONE-02).
- [ ] Round 2 checks from `docs/HANDOFF.md` section 3 step 1 done on QA: sell 1.5 pcs, Add new item on a paper
      order, credit (part payment, Credit, Add payment, Who owes money, opening balance), quotes (PDF, WhatsApp,
      Create order, Open quotes). App overview opens from More for an app admin (ADMIN-01).
- [ ] CI green on the `prod-ready` commit to release (GitHub > Actions > CI). Note the sha: ____________
- [ ] `docs/QA-CHECKLIST.md` and `docs/SESSION-NOTES.md` updated with the round 2 results (HANDOFF step 3).
- [ ] Owner says **go** for the production release (in writing, in the project thread).

## 2. Backup (VM, owner or the local session with SSH)
- [ ] Fresh dump: `~/Plant_Tech/deploy/backup.sh`. On aecbef5 the old script makes the local dump and then reports
      "not off the VM": expected (RELEASE-DEC-2026 step 2).
- [ ] Copy that dump off the VM by hand to the R2 `/prod` remote named in `BACKUP_RCLONE_REMOTE` (read the name,
      print no keys), the same way the new `backup.sh` does it:
      `rclone copyto <dump> <remote>/<dump file name>` and the `.sha256` beside it, then
      `rclone check --one-way <backups folder> <remote> --include "<dump file name>*"`.
- [ ] Write down the dump's file name: ____________

## 3. Env and config (VM, names only, never print values)
- [ ] `~/Plant_Tech/deploy/.env` still has `ENV=production`, `BACKUP_UNENCRYPTED`, `BACKUP_RCLONE_REMOTE`
      (RELEASE-DEC-2026: no new keys needed for this release).
- [ ] `ALLOW_NO_ROLLBACK` is NOT in the file (it was for the first deploy only): `grep -c '^ALLOW_NO_ROLLBACK=' ~/Plant_Tech/deploy/.env` prints 0.
- [ ] Disk and memory headroom: `df -h /` and `free -m` (13 Dec: disk 16%, memory 2.9 of 24 GB).
- [ ] All four `nurserypos` containers healthy: `cd ~/Plant_Tech/deploy && docker compose ps`.
- [ ] GitHub > Settings > Environments > `production` still has the owner as required reviewer.
- [ ] Numbers before the release (to compare in step 5): shops, bills and sales as App overview shows them
      (production app, app admin login).

## 4. Server deploy
- [ ] Claude pushes: `git push origin prod-ready:main` (only after the go in step 1).
- [ ] GitHub > Actions > "Backend deploy" (run for `main`): tests pass (a failure stops the release; only the
      releaser may override with `release_anyway_reason`), the arm64 image builds (up to ~30 min).
- [ ] Owner clicks Review deployments > production > Approve.
- [ ] The run ends green after its public `/health` and `/readyz` check. The VM's `deploy.sh prod` runs migrations
      with the old version still serving, swaps `web` and `worker`, and puts the old image back by itself if
      `/readyz` is not 200 three times within 90 s.
- [ ] The PRODUCTION test-result email arrived at the Nexora address.

## 5. Smoke tests (right after the deploy)
- [ ] `https://nurserypos.140-238-251-141.sslip.io/readyz` answers `{"ok": true, "checks": {"mongo": ..., "storage": "ok"}}`.
- [ ] `/health` answers on the live address and on the VM: `curl -s 127.0.0.1:8120/health`.
- [ ] Round 2 is live: `GET /api/customers/abc/ledger` answers **401** (404 = round 2 missing). Do not use
      `/api/customers/outstanding` as the test (round 1 answers it with 401 too).
- [ ] App overview is live: `GET /api/admin/overview` answers 401 without login (404 = missing).
- [ ] `docker inspect` shows `Memory=0` and `NanoCpus=0` for the nurserypos containers.
- [ ] Production app (1.2.0 build 5) still logs in; the owner's shop shows today's bills; App overview numbers match step 3.
- [ ] One test bill in the owner's own shop (RUNBOOK 1, step 5), not the demo shop, then cancel it if not wanted.
- [ ] Sentry: no new errors for this release; uptime monitor green.

## 6. After a good deploy (same day, owner's go per step)
- [ ] Rename `Plant_Tech` -> `harahisaab-prod` (RUNBOOK section 1 "Renaming", production values: project
      `harahisaab-prod`, `VOLUME_PREFIX=nurserypos`, state `prod`). About a minute of downtime. Check `/readyz` after.
- [ ] Cron lines to the new folder: db-backup and demo-refresh (log `~/harahisaab-demo-prod.log`).
- [ ] Retire the old name's job results: move `/var/lib/cron-status/nurserypos__*.prom` to
      `/var/lib/cron-status/retired-<date>/`, then check Grafana shows only `harahisaab-prod` jobs, with success.
      Never mute or delete alert rules for this (they are per app and job).
- [ ] `sudo add-site.sh <address> 8120 --app harahisaab-prod --purpose "..."`.
- [ ] Next morning: the 02:00 UTC backup is green in Grafana and the file is in R2 `/prod`. Tell the VM chat that
      H1 and H2 are done.

## 7. App build and release (separate go, after steps 4-5 look right)
- [ ] Owner tests the release in the browser and says go for the production app build (CLAUDE.md standing rule).
- [ ] GitHub > Actions > App build > Run workflow: branch **main**, profile **prod-apk**, a short note; approve in
      the production environment. Round 2 changed the runtime fingerprint (WhatsApp Business native module), so
      this must be a new build, not an over-the-air update.
- [ ] Install the APK from the run summary on the owner's phone: login kept, decimals, credit, quotes,
      WhatsApp Business, App overview.
- [ ] Share the APK link with the shops.

## 8. Rollback plan
- **Deploy fails readiness:** nothing to do; the old image is already back and the run is red. Read the run log
  and `docker compose logs --tail 100 web`.
- **Code is wrong after a good deploy** (before the rename): `~/Plant_Tech/deploy/deploy.sh prod rollback` puts
  back aecbef5's image (after the rename: `~/harahisaab-prod/deploy/deploy.sh prod rollback`). Migrations only add,
  so the old code runs on the migrated data. Then revert the bad commit on `main` by pull request, or the next push
  deploys it again.
- **Rename went wrong:** RUNBOOK "Renaming", last paragraph (`docker compose stop`, move folder and state back,
  `.env.before-rename` back to `.env`, `docker compose up -d --no-build` in the old folder).
- **Data damaged:** an image rollback does not undo data. Decide with the owner: fix forward (preferred) or restore
  the step 2 dump (RUNBOOK section 4; a restore loses every bill since the dump).
- **App build bad:** do not share it; the shops stay on the current production app (1.2.0 build 5)
  while the server's minimum app version is not raised.
