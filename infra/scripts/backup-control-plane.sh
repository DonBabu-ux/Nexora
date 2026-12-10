#!/usr/bin/env bash
# NEXORA control-plane MySQL backup.
# Produces BACKUP_DIR/nexora_<db>_<timestamp>.sql.gz (mode 0600).
#
# Env: DB_HOST DB_PORT DB_USER DB_PASSWORD DB_NAME BACKUP_DIR (default ./backups)
# Works against a direct MySQL host, or via docker compose when
# USE_DOCKER_COMPOSE=1 (uses the db service from the repo-root compose file).
# Restore:  gunzip -c <file> | mysql <connector args> <db>
# Keep backups off-box; this script intentionally does not upload anywhere.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
DB_NAME="${DB_NAME:-nexora}"
STAMP="$(date +%Y%m%d_%H%M%S)"
OUT="${BACKUP_DIR}/nexora_${DB_NAME}_${STAMP}.sql.gz"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR" || true

if [ "${USE_DOCKER_COMPOSE:-}" = "1" ]; then
  # shellcheck disable=SC2086
  docker compose exec -T db mysqldump -uroot -p"${DB_ROOT_PASSWORD:?DB_ROOT_PASSWORD required}" \
    --single-transaction --routines --triggers "$DB_NAME" | gzip > "$OUT"
else
  : "${DB_HOST:?DB_HOST required}" "${DB_USER:?DB_USER required}" "${DB_PASSWORD:?DB_PASSWORD required}"
  MYSQL_PWD="$DB_PASSWORD" mysqldump -h "$DB_HOST" -P "${DB_PORT:-3306}" -u "$DB_USER" \
    --single-transaction --routines --triggers "$DB_NAME" | gzip > "$OUT"
fi
chmod 600 "$OUT"
ls -lh "$OUT"
echo "[backup] wrote $OUT"
echo "[backup] restore: gunzip -c $OUT | mysql <your connection args> $DB_NAME"
