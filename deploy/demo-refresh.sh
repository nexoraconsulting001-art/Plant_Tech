#!/usr/bin/env bash
# Keeps a demo shop looking fresh: once a day every date in the shop moves forward, so its newest day of
# orders is today again. Runs only on a shop marked demo (backend/demo_data.py seed marks it; demo_data.py refuses
# any other shop). On production (owner, 11 Nov 2026) the mark can only be on a shop that was new and empty when
# it was seeded, so real shops' bills (tax records) are never moved.
# Cron on the VM (UTC), daily at 5:30 am India time:
#   0 0 * * * bash /home/ubuntu/harahisaab-staging/deploy/demo-refresh.sh staging 9654346434 >> /home/ubuntu/harahisaab-demo-staging.log 2>&1
#   2 0 * * * bash /home/ubuntu/harahisaab-prod/deploy/demo-refresh.sh prod 9654346434 >> /home/ubuntu/harahisaab-demo-prod.log 2>&1
# First time for a shop: docker compose exec web python demo_data.py seed --phone <owner phone>
# Before the server's switch-over to the new folder names, the old ones (~/Plant_Tech-staging, ~/Plant_Tech) are used.
set -euo pipefail
new_or_old() { if [ ! -e "$1" ] && [ -e "$2" ]; then echo "$2"; else echo "$1"; fi; }

case "${1:-}" in
  staging) DIR=$(new_or_old "$HOME/harahisaab-staging" "$HOME/Plant_Tech-staging") ;;
  prod) DIR=$(new_or_old "$HOME/harahisaab-prod" "$HOME/Plant_Tech") ;;
  *) echo "usage: demo-refresh.sh staging|prod <owner phone>" >&2; exit 2 ;;
esac
PHONE="${2:?owner phone}"

cd "$DIR/deploy"
docker compose exec -T web python demo_data.py refresh --phone "$PHONE" </dev/null
