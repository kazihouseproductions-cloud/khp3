#!/bin/sh
# Run as postgres on the private socket inside the database container.
set -eu
umask 077
dir=${KHP_BASE_DIR:-/backup/base}
[ -d "$dir" ] && [ ! -L "$dir" ] || exit 1
mkdir "$dir/.running"
trap 'rmdir "$dir/.running"' EXIT
folder=$(mktemp -d "$dir/base-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
# Spread checkpoint I/O except for the short-lived synthetic test cluster.
checkpoint=spread
if [ "${KHP_BACKUP_TEST_FAST:-0}" = 1 ]; then
    checkpoint=fast
fi
pg_basebackup --no-password --pgdata="$folder/data" --wal-method=stream \
    --checkpoint="$checkpoint" --manifest-checksums=SHA256
pg_verifybackup "$folder/data" >&2
sync -f "$folder"
touch "$folder/VERIFIED"
sync -f "$folder"
printf '%s\n' "$folder"
