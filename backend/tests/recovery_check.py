"""Replay a fresh PostgreSQL physical backup to a known WAL position without a host mount."""

import subprocess
from pathlib import Path

DEPLOY = Path(__file__).resolve().parents[2] / "deploy" / "khp3"
PREPARE = """set -eu
umask 077
root=$(mktemp -d)
export PGHOST=$root PGDATABASE=postgres PGUSER=postgres
export KHP_WAL_DIR=$root/wal KHP_BASE_DIR=$root/base KHP_BACKUP_TEST_FAST=1
mkdir "$KHP_WAL_DIR" "$KHP_BASE_DIR"
"""
EXERCISE = r"""
initdb --no-locale --no-sync -D "$root/source" --auth-local=trust --auth-host=reject >/dev/null
cat >>"$root/source/postgresql.conf" <<CONFIG
listen_addresses=''
unix_socket_directories='$root'
shared_buffers='32MB'
archive_mode=on
wal_level=replica
archive_timeout='60s'
archive_command='/bin/sh $root/archive-wal.sh "%p" "%f"'
CONFIG
pg_ctl -D "$root/source" -l "$root/log" -w start
query() { psql -XqAt --no-password -v ON_ERROR_STOP=1 -c "$1"; }
query 'CREATE TABLE sample (n int primary key); INSERT INTO sample VALUES (1)'
folder=$(sh "$root/backup-db.sh")
test -f "$folder/VERIFIED"
test ! -d "$root/base/.running"
query 'INSERT INTO sample VALUES (2)'
query "SELECT pg_create_restore_point('khp3_checked')" >/dev/null
segment=$(query "SELECT pg_walfile_name(pg_current_wal_lsn())")
query 'INSERT INTO sample VALUES (3)'
query 'SELECT pg_switch_wal()' >/dev/null
for n in $(seq 1 60); do
    test -s "$root/wal/$segment" && break
    sleep 0.5
done
test -s "$root/wal/$segment" || { cat "$root/log"; exit 1; }
test "$(query 'SELECT sum(n) FROM sample')" = 6
pg_ctl -D "$root/source" -w -m fast stop
cp "$root/wal/$segment" "$root/retry"
sh "$root/archive-wal.sh" "$root/retry" "$segment"
if sh "$root/archive-wal.sh" "$root/backup-db.sh" "$segment"; then exit 1; fi
if sh "$root/archive-wal.sh" "$root/retry" ../unexpected; then exit 1; fi
cmp "$root/retry" "$root/wal/$segment"
test ! -f "$root/unexpected"
cp -a "$folder/data" "$root/recovered"
pg_verifybackup "$root/recovered"
cat >>"$root/recovered/postgresql.auto.conf" <<CONFIG
restore_command='cp $root/wal/%f %p'
archive_mode=off
recovery_target_name='khp3_checked'
recovery_target_action='promote'
CONFIG
touch "$root/recovered/recovery.signal"
pg_ctl -D "$root/recovered" -l "$root/replay" -w start || { cat "$root/replay"; exit 1; }
for n in $(seq 1 30); do
    test "$(query 'SELECT pg_is_in_recovery()')" = f && break
    sleep 0.5
done
test "$(query 'SELECT pg_is_in_recovery()')" = f
test "$(query 'SELECT array_agg(n ORDER BY n) FROM sample')" = '{1,2}' || {
    cat "$root/replay"
    exit 1
}
pg_ctl -D "$root/recovered" -m fast -w stop
pg_verifybackup "$folder/data"
printf x >>"$folder/data/PG_VERSION"
if pg_verifybackup "$folder/data" >"$root/verify-log" 2>&1; then exit 1; fi
grep -q PG_VERSION "$root/verify-log"
echo "Verified base, WAL retry and conflict, named target, excluded later row and rejected corruption."
"""


def main():
    script = PREPARE
    for name in ("archive-wal.sh", "backup-db.sh"):
        source = (DEPLOY / name).read_text(encoding="ascii")
        script += f"""cat >"$root/{name}" <<'SCRIPT'
{source}
SCRIPT
"""
    subprocess.run(
        [
            "docker",
            "--context",
            "desktop-linux",
            "run",
            "--rm",
            "-i",
            "--network",
            "none",
            "--user",
            "postgres",
            "--read-only",
            "--cap-drop=ALL",
            "--security-opt",
            "no-new-privileges",
            "--tmpfs",
            "/tmp:rw,mode=1777,nosuid,nodev,noexec,size=600m",
            "--memory",
            "1g",
            "--cpus=1",
            "--entrypoint",
            "/bin/sh",
            "postgres:18-bookworm",
            "-s",
        ],
        input=(script + EXERCISE).encode("ascii"),
        check=True,
        timeout=180,
    )


if __name__ == "__main__":
    main()
