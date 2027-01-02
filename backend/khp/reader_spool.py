"""Durable local transport, one SQLite file per reader, with no Portal data authority."""

import sqlite3
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path
from uuid import UUID

from .core import DHAKA, now
from .reader_device import Device, Snapshot, snapshot
from .reader_wire import BatchReceipt, Packet, Run


class Spool:
    def __init__(self, root: Path, device: Device):
        self.path = root / (device.reader_id.hex + ".sqlite3")
        self.device = device
        # Bind the journal to physical identity and the approved cutoff. A key rotation is independent.
        identity = sha256(
            device.model_dump_json(
                include={"reader_id", "office", "model", "serial", "start"}
            ).encode()
        ).digest()
        with self.session() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS binding(id INTEGER PRIMARY KEY CHECK(id=1),reader TEXT NOT NULL,source BLOB,initial INTEGER DEFAULT 1);
                CREATE TABLE IF NOT EXISTS queued(seq INTEGER PRIMARY KEY AUTOINCREMENT,packet BLOB NOT NULL,digest TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS requested(id TEXT PRIMARY KEY);
                CREATE TABLE IF NOT EXISTS observed(digest BLOB PRIMARY KEY) WITHOUT ROWID;
                CREATE TABLE IF NOT EXISTS acknowledged(seq INTEGER PRIMARY KEY,receipt BLOB NOT NULL);
            """)
            db.execute(
                "INSERT OR IGNORE INTO binding(id,reader,source) VALUES(1,?,?)",
                (device.reader_id.hex, identity),
            )
            if db.execute("SELECT source FROM binding").fetchone()[0] != identity:
                raise ValueError("Spool belongs to a different reader or cutoff")

    @contextmanager
    def session(self) -> Iterator[sqlite3.Connection]:
        db = sqlite3.connect(self.path, timeout=5)
        try:
            db.execute("PRAGMA synchronous=FULL")
            db.execute("PRAGMA secure_delete=ON")
            with db:
                yield db
        finally:
            db.close()

    def capture(
        self, request: UUID | None = None, read: Callable[[Device], Snapshot] = snapshot
    ) -> bool:
        # Exactly one producer for this reader. Never hold SQLite open on a network call.
        with self.session() as db:
            if (
                request
                and db.execute("SELECT id FROM requested WHERE id=?", (str(request),)).fetchone()
            ):
                return False
            first = db.execute("SELECT initial FROM binding").fetchone()[0]
        snap = read(self.device)
        if first and not snap.failure:
            second = read(self.device)
            if second.failure:
                snap = second
            elif snap != second:
                snap.failure = "unstable_count"
        with self.session() as db:
            db.execute("BEGIN IMMEDIATE")
            if request:
                db.execute("INSERT INTO requested VALUES(?)", (str(request),))
            fresh = []
            if not snap.failure:
                for row in snap.rows:
                    if row.instant.astimezone(DHAKA).date() < self.device.start:
                        continue
                    key = sha256(row.model_dump_json().encode()).digest()
                    # The hash and original packet enter the same durable transaction.
                    if db.execute("INSERT OR IGNORE INTO observed VALUES(?)", (key,)).rowcount:
                        fresh.append(row)
                db.execute("UPDATE binding SET initial=0")
            run = Run(
                reader_id=self.device.reader_id,
                serial=self.device.serial,
                request_id=request,
                read_at=now(),
                before=snap.before,
                after=snap.after,
                scanned=snap.scanned,
                capacity=snap.capacity,
                total=len(fresh),
            )

            def append(part: Packet) -> None:
                db.execute(
                    "INSERT INTO queued(packet,digest) VALUES(?,?)", (part.wire(), part.digest())
                )

            ordinal = 0
            for start in range(0, len(fresh), 500):
                append(
                    Packet(
                        **run.model_dump(),
                        ordinal=ordinal,
                        marker="rows",
                        rows=fresh[start : start + 500],
                    )
                )
                ordinal += 1
            append(
                Packet(
                    **run.model_dump(),
                    ordinal=ordinal,
                    marker="failed" if snap.failure else "complete",
                    failure=snap.failure,
                    rows=[],
                )
            )
        return True

    def deliver(self, send: Callable[[Packet], BatchReceipt]) -> bool:
        with self.session() as db:
            row = db.execute("SELECT seq,packet,digest FROM queued ORDER BY seq LIMIT 1").fetchone()
        if not row:
            return False
        seq, raw, digest = row
        packet = Packet.model_validate_json(raw)
        if (
            packet.wire() != raw
            or packet.digest() != digest
            or packet.reader_id != self.device.reader_id
        ):
            raise ValueError("Spool verification failed")
        receipt = send(packet)
        if (
            receipt.reader_id,
            receipt.run_id,
            receipt.batch_id,
            receipt.digest,
            receipt.marker,
            receipt.accepted + receipt.duplicates,
        ) != (
            packet.reader_id,
            packet.run_id,
            packet.batch_id,
            digest,
            packet.marker,
            len(packet.rows),
        ):
            raise ValueError("Delivery was not acknowledged")
        with self.session() as db:
            db.execute(
                "INSERT INTO acknowledged VALUES(?,?)", (seq, receipt.model_dump_json().encode())
            )
            if (
                db.execute("DELETE FROM queued WHERE seq=? AND digest=?", (seq, digest)).rowcount
                != 1
            ):
                raise ValueError("Unexpected spool sequence")
        return True
