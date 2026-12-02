#!/usr/bin/env bash
# Dumps the local DB and archives data/ into backups/<timestamp>/.
set -euo pipefail
cd "$(dirname "$0")/.."
stamp=$(date +%Y%m%d-%H%M%S)
out="backups/$stamp"
mkdir -p "$out"
docker compose exec -T db pg_dump -U video -d video_real --format=custom > "$out/db.dump"
if [ -d data ]; then tar -czf "$out/data.tgz" data; fi
echo "Backup written to $out"
echo "Restore DB: docker compose exec -T db pg_restore -U video -d video_real --clean < $out/db.dump"
