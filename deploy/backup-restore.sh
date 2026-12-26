#!/usr/bin/env bash
set -euo pipefail

# FleetPulse Daily PostgreSQL Backup & Restore Script (AWS Sydney ap-southeast-2)
BACKUP_BUCKET="${BACKUP_BUCKET:-s3://fleetpulse-backups-ap-southeast-2}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="/tmp/fleetdb-${STAMP}.sql.gz"

case "${1:-backup}" in
  backup)
    : "${DATABASE_URL:?DATABASE_URL required}"
    pg_dump "$DATABASE_URL" --no-owner --no-privileges | gzip > "$OUT"
    aws s3 cp "$OUT" "${BACKUP_BUCKET}/daily/fleetdb-${STAMP}.sql.gz" --sse AES256
    rm -f "$OUT"
    echo "Backup uploaded to ${BACKUP_BUCKET}/daily/fleetdb-${STAMP}.sql.gz"
    ;;
  restore)
    KEY="${2:?Provide S3 key to restore, e.g. daily/fleetdb-20261226T000000Z.sql.gz}"
    : "${RESTORE_DATABASE_URL:?RESTORE_DATABASE_URL required}"
    aws s3 cp "${BACKUP_BUCKET}/${KEY}" /tmp/restore.sql.gz
    gunzip -c /tmp/restore.sql.gz | psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1
    rm -f /tmp/restore.sql.gz
    echo "Restored ${KEY} into target database."
    ;;
  *)
    echo "Usage: $0 [backup|restore <s3-key>]"
    exit 1
    ;;
esac
