#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
backup_dir="${HOME}/portfolio-backups"
mkdir -p "$backup_dir"
container=$(docker compose ps -q backend)
test -n "$container"
image=$(docker inspect --format '{{.Image}}' "$container")
name="portfolio-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
# Only this short-lived process has access to previous snapshots.
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges:true \
    --volumes-from "$container" --mount "type=bind,source=$backup_dir,target=/backups" \
    -e SQLITE_PATH=/var/lib/portfolio/portfolio.sqlite "$image" \
    node dist/server/src/database/cli.js backup "/backups/$name"
test -s "$backup_dir/$name"
# Prune dated snapshots only after a successful verified backup.
find "$backup_dir" -maxdepth 1 -type f -name 'portfolio-????????T??????Z.sqlite' -mtime +30 -delete
