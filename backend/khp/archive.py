"""Operator-only logical checkpoint for the implemented domains. Run with writers quiesced."""

import argparse
import os
import sqlite3
import subprocess
from contextlib import closing
from hashlib import file_digest
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal
from uuid import UUID

from sqlalchemy import Connection, create_engine, text
from sqlalchemy.engine import URL
from sqlalchemy.exc import SQLAlchemyError

from .config import Settings, database_url
from .core import Model
from .reader_wire import Packet
from .uploads import sync_directory


class Required(Model):
    area: Literal["objects", "parts", "reader-spool"]
    key: UUID
    length: int
    sha256: str

    def path(self, root: Path) -> Path:
        return (
            root / self.area / (self.key.hex + (".sqlite3" if self.area == "reader-spool" else ""))
        )


class Inventory(Model):
    workspace: UUID
    revision: str
    sequence: int
    files: list[Required]


class Manifest(Model):
    generation: Literal[1] = 1
    created_at: str
    wal_observation: str
    dump_sha256: str
    inventory: Inventory


def transport(conn: Connection, storage: Path) -> list[Required]:
    directory = storage / "reader-spool"
    ids = list(conn.execute(text("SELECT id FROM attendance.readers ORDER BY id")).scalars())
    if directory.is_symlink():
        raise ValueError("Expected a private reader directory")
    expected = {key.hex + ".sqlite3" for key in ids}
    if expected != {p.name for p in directory.glob("*.sqlite3")} or any(
        directory.glob("*.sqlite3-*")
    ):
        raise ValueError("Reader spool inventory differs or is still active")
    items = []
    for key in ids:
        file = directory / (key.hex + ".sqlite3")
        digest = checksum(file)
        with closing(sqlite3.connect(file.resolve().as_uri() + "?mode=ro", uri=True)) as spool:
            if spool.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise ValueError("Reader spool failed integrity check")
            if spool.execute("SELECT reader FROM binding WHERE id=1").fetchone() != (key.hex,):
                raise ValueError("Missing reader identity")
            for packet, expected_digest in spool.execute("SELECT packet,digest FROM queued"):
                part = Packet.model_validate_json(packet)
                if (
                    part.reader_id != key
                    or part.wire() != packet
                    or part.digest() != expected_digest
                ):
                    raise ValueError("Reader spool mismatch")
        items.append(
            Required(area="reader-spool", key=key, length=file.stat().st_size, sha256=digest)
        )
    return items


def inventory(conn: Connection, storage: Path) -> Inventory:
    workspace, sequence = conn.execute(text("SELECT id,event_no FROM org.workspaces")).one()
    revision = conn.execute(text("SELECT version_num FROM public.alembic_version")).scalar_one()
    files = conn.execute(
        text("""SELECT 'objects' area,storage_key AS key,byte_count AS length,encode(sha256,'hex') AS sha256
        FROM media.file_versions
        UNION ALL SELECT 'objects',storage_key,byte_count,encode(sha256,'hex') FROM media.board_images
        UNION ALL SELECT 'objects',storage_key,byte_count,encode(sha256,'hex')
        FROM finance.receipt_objects
        UNION ALL SELECT 'objects',storage_key,byte_count,encode(sha256,'hex')
        FROM staff.request_evidence
        UNION ALL SELECT 'objects',storage_key,byte_count,encode(sha256,'hex')
        FROM media.review_objects
        UNION ALL SELECT 'parts',p.key,p.length,encode(p.sha256,'hex')
        FROM media.upload_parts p JOIN media.upload_sessions u
        ON p.workspace_id=u.workspace_id AND p.upload_id=u.id WHERE u.state IN ('receiving','verifying')
        UNION ALL SELECT 'parts',p.key,p.length,encode(p.sha256,'hex')
        FROM media.drive_parts p JOIN media.drive_changes c ON c.id=p.change_id WHERE c.state='review'
        ORDER BY area,key""")
    )
    return Inventory(
        workspace=workspace,
        sequence=sequence,
        revision=revision,
        files=[Required.model_validate(dict(r)) for r in files.mappings()]
        + transport(conn, storage),
    )


def checksum(path: Path) -> str:
    if path.is_symlink() or not path.is_file():
        raise ValueError("Required regular file missing")
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def validate(path: Path, item: Required) -> None:
    if path.stat().st_size != item.length or checksum(path) != item.sha256:
        raise ValueError("Recovery file failed integrity check")


def dump_snapshot(url: URL, snapshot: str, destination: Path) -> None:
    if not url.username or not url.host or not url.database or url.query or "=" in url.database:
        raise ValueError(
            "Use explicit PostgreSQL connection fields and libpq TLS environment settings"
        )
    port = str(url.port or 5432)
    env = {
        k: v
        for k, v in os.environ.items()
        if k not in {"PGPASSWORD", "PGSERVICE", "PGSERVICEFILE"} and not k.startswith("KHP_")
    }
    with TemporaryDirectory() as directory:
        if url.password:
            if "\n" in url.password or "\r" in url.password:
                raise ValueError("Invalid credential file")
            match = [url.host, port, url.database, url.username, url.password]
            tmp = Path(directory) / "pgpass"
            with tmp.open("x", encoding="utf8") as fp:
                tmp.chmod(0o600)
                fp.write(
                    ":".join(v.replace("\\", "\\\\").replace(":", "\\:") for v in match) + "\n"
                )
            env["PGPASSFILE"] = str(tmp)
        subprocess.run(
            [
                "pg_dump",
                "--format=custom",
                "--no-password",
                "--host",
                url.host,
                "--port",
                port,
                "--username",
                url.username,
                "--dbname",
                url.database,
                "--snapshot",
                snapshot,
                "--file",
                str(destination),
            ],
            check=True,
            env=env,
        )


def create(url: URL, storage: Path, generation: Path) -> None:
    if generation.resolve().is_relative_to(storage.resolve()):
        raise ValueError("Use a separate recovery directory")
    generation.mkdir(mode=0o700, exist_ok=False)
    archive = generation / "database.dump"
    engine = create_engine(url, hide_parameters=True)
    try:
        with engine.begin() as conn:
            conn.exec_driver_sql("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            snapshot, lsn, snapshot_at = conn.exec_driver_sql(
                "SELECT pg_export_snapshot(),pg_current_wal_lsn()::text,transaction_timestamp()"
            ).one()
            required = inventory(conn, storage)
            dump_snapshot(url, snapshot, archive)
    finally:
        engine.dispose()
    for area in ("objects", "parts", "reader-spool"):
        (generation / area).mkdir(mode=0o700)
    for item in required.files:
        source = item.path(storage)
        output = item.path(generation)
        if source.is_symlink() or not source.is_file():
            raise ValueError("Missing required media")
        with source.open("rb") as reader, output.open("xb") as writer:
            while block := reader.read(1024 * 1024):
                writer.write(block)
            writer.flush()
            os.fsync(writer.fileno())
        validate(output, item)
    for area in ("objects", "parts", "reader-spool"):
        sync_directory(generation / area)
    manifest = Manifest(
        created_at=snapshot_at.isoformat(),
        wal_observation=lsn,
        dump_sha256=checksum(archive),
        inventory=required,
    )
    with (generation / "manifest.json").open("x", encoding="utf8") as marker:
        marker.write(manifest.model_dump_json())
        marker.flush()
        os.fsync(marker.fileno())
    sync_directory(generation)
    sync_directory(generation.parent)
    # Failure before this point must never refresh the age reported to an operator.
    digest = bytes.fromhex(checksum(generation / "manifest.json"))
    try:
        with engine.begin() as conn:
            conn.execute(
                text("""INSERT INTO ops.backup_runs(workspace_id,snapshot_at,schema_version,manifest_sha256)
                    VALUES(:workspace,:stamp,:revision,:digest)"""),
                {
                    "workspace": required.workspace,
                    "stamp": snapshot_at,
                    "revision": required.revision,
                    "digest": digest,
                },
            )
    finally:
        engine.dispose()


def verify(url: URL, storage: Path, generation: Path) -> None:
    if not url.database or not url.database.startswith("restore_"):
        raise ValueError("Use an isolated restore database")
    manifest = Manifest.model_validate_json((generation / "manifest.json").read_bytes())
    if checksum(generation / "database.dump") != manifest.dump_sha256:
        raise ValueError("Archive changed")
    engine = create_engine(url, hide_parameters=True)
    try:
        with engine.begin() as conn:
            conn.exec_driver_sql("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            actual = inventory(conn, storage)
    finally:
        engine.dispose()
    if manifest.inventory != actual:
        raise ValueError("Restored database differs from manifest")
    for item in actual.files:
        validate(item.path(storage), item)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["create", "verify"])
    parser.add_argument("generation", type=Path)
    args = parser.parse_args()
    settings = Settings(database_url("MIGRATION"))
    if not args.generation.is_absolute() or not settings.storage.is_absolute():
        raise SystemExit("Set KHP_STORAGE and the generation directory to absolute private paths")
    try:
        (create if args.action == "create" else verify)(
            settings.url, settings.storage, args.generation
        )
    except (SQLAlchemyError, OSError, ValueError, sqlite3.Error, subprocess.SubprocessError):
        raise SystemExit("Recovery check failed. Keep the generation isolated.") from None
    print(
        "Logical archive created"
        if args.action == "create"
        else "Restored media and inventory verified"
    )


if __name__ == "__main__":
    main()
