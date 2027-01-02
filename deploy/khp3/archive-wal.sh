#!/bin/sh
# PostgreSQL invokes this under its own uid. A conflicting file must fail closed.
set -eu
umask 077
source_file=$1
name=$2
dir=${KHP_WAL_DIR:-/backup/wal}
case "$name" in
    ""|.*|*[!A-Za-z0-9_.-]*) exit 1 ;;
esac
destination=$dir/$name
[ -d "$dir" ] && [ ! -L "$dir" ] || exit 1
[ ! -L "$destination" ] || exit 1
if [ ! -e "$destination" ]; then
    tmp=$(mktemp "$dir/.incoming.XXXXXXXX")
    trap 'rm -f -- "$tmp"' EXIT
    cp -- "$source_file" "$tmp"
    sync -f "$tmp"
    # Publish a complete copy without clobbering an existing archive on retry.
    ln -T -- "$tmp" "$destination" || [ -f "$destination" ]
fi
[ -f "$destination" ] && [ ! -L "$destination" ] || exit 1
cmp -s -- "$source_file" "$destination"
sync -f "$dir"
