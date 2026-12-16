# Production release, December 2026 (prepared 13 Dec 2026)

**Status: released 14 Dec 2026** (`main` 368888a, deploy healthy 20:47 IST). Steps 5-7 done; checked on the VM 16 Dec:
production runs from `~/harahisaab-prod`, cron reports as `harahisaab-prod`, backups reach R2 `/prod` nightly. The
sections below are kept as the record of how it was done. Servers: currently only `personal-vm`.

What goes live: everything on QA since the 10 Nov release (`main` aecbef5 -> `prod-ready`, 20 commits): round 2,
the App overview dashboard, the folder rename support, backups to Cloudflare R2, no memory or CPU caps (3000 MB
budget label), orjson removed. `main` fast-forwards to `prod-ready`: no merge.

## Checked on the server, 13 Dec 2026
- Live runs aecbef5 in `~/Plant_Tech`, project `nurserypos`, port 8120, all four containers healthy.
- `~/harahisaab-prod` and `~/.harahisaab/prod` do not exist yet, so the new deploy scripts use `~/Plant_Tech` and
  `~/.nurserypos/prod`: the push deploys in place. Volumes `nurserypos_*` keep their names.
- The deploy key runs `~/bin/harahisaab-ci-deploy` (installed 6 Dec), which knows both folder names.
- Live `deploy/.env` already has `BACKUP_UNENCRYPTED` and `BACKUP_RCLONE_REMOTE` (R2 `/prod`). No new keys needed.
- Disk 16% used; memory 2.9 GB of 24 GB in use.

## Steps (owner's go; not between 18:00 and 21:30 IST)
1. QA tested and the owner says go.
2. Fresh backup: `~/Plant_Tech/deploy/backup.sh` (the old script makes the local dump and then reports
   "not off the VM": expected), and copy that dump to R2 `/prod` by hand.
3. `git push origin prod-ready:main`. The owner clicks Approve in GitHub (Environment "production").
4. Check: `/health` on 8120 and the live address, the version, record counts as before, a test bill on the demo shop
   only if it is not destructive, and `docker inspect` shows Memory=0 and NanoCpus=0 for the nurserypos containers.
5. Rename (RUNBOOK section 1, "Renaming", production values: `Plant_Tech` -> `harahisaab-prod`, project
   `nurserypos` -> `harahisaab-prod`, `VOLUME_PREFIX=nurserypos`, state `prod`). About a minute of downtime.
6. Cron lines to the new folder: db-backup (`cron-status db-backup harahisaab-prod`) and demo-refresh
   (`cron-status demo-refresh harahisaab-prod`, log `~/harahisaab-demo-prod.log`).
7. Re-register the live web address under the new app name: `sudo add-site.sh <address> 8120 --app
   harahisaab-prod --purpose "..."` (clears "Container missing" emails for the old name, VM chat's H2).
   Then retire the old name's job results: `mkdir -p /var/lib/cron-status/retired-<date>` and move
   `/var/lib/cron-status/nurserypos__*.prom` into it. They keep their last result (here: the 14 Dec failure) and
   Grafana alerts on them as "late"/"failed" for ever. Do not mute or delete the alert rules: they are per app and
   job, so the new name is watched already. (Missed on 14 Dec; fixed 16 Dec, "Fixed" emails 09:43/09:45 IST.)
8. Next morning: the 02:00 UTC backup is green in Grafana and the file is in R2 `/prod` (VM chat's H1). Tell the VM
   chat H1 and H2 are done.
9. Production app build: only on the owner's separate go, after steps 1-4 look right.

## Back out
- The code: `~/Plant_Tech/deploy/deploy.sh prod rollback` (before the rename) puts back aecbef5's image. Migrations
  only add, so the old code runs on the migrated data.
- The rename: RUNBOOK "Renaming", the last paragraph.
