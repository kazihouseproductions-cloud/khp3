"""Create a new loopback-only PostgreSQL cluster. Never reuse any configured database."""

import asyncio
import secrets
import socket
import subprocess
import sys
from collections.abc import Iterator

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from psycopg import sql
from sqlalchemy.engine import URL

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


@pytest.fixture
def measured_host(monkeypatch):
    monkeypatch.setenv("KHP_INFERENCE_FLOOR_MIB", "5120")
    monkeypatch.setattr("khp.compute.memory", lambda: (5500, 900000))


@pytest.fixture(scope="session")
def cluster(tmp_path_factory: pytest.TempPathFactory) -> Iterator[URL]:
    directory = tmp_path_factory.mktemp("khp_pg")
    data = str(directory / "data")
    owner = URL.create(
        "postgresql",
        username="migration",
        password=secrets.token_hex(24),
        host="127.0.0.1",
        port=free_port(),
        database="postgres",
    )
    bootstrap = directory / "bootstrap"
    try:
        with bootstrap.open("x", encoding="ascii") as cred:
            bootstrap.chmod(0o600)
            cred.write(f"{owner.password}\n")
        subprocess.run(
            [
                "initdb",
                "--no-sync",
                "-D",
                data,
                "-A",
                "scram-sha-256",
                "-U",
                "migration",
                f"--pwfile={bootstrap}",
                "-E",
                "UTF8",
                "--no-locale",
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )
    finally:
        bootstrap.unlink(missing_ok=True)
    ctl = ["pg_ctl", "-D", data, "-w"]
    subprocess.run(
        [*ctl, "-l", str(directory / "log"), "-o", f"-h 127.0.0.1 -p {owner.port}", "start"],
        check=True,
    )
    try:
        with psycopg.connect(owner.render_as_string(hide_password=False), autocommit=True) as db:
            db.execute("CREATE ROLE khp_api NOLOGIN")
            db.execute("CREATE ROLE khp_worker NOLOGIN")
            db.execute("CREATE ROLE khp_ingest NOLOGIN")
            db.execute("CREATE ROLE ingest LOGIN")
            db.execute("GRANT khp_ingest TO ingest")
            db.execute(
                "CREATE ROLE runtime LOGIN PASSWORD "
                + sql.Literal(secrets.token_hex(24)).as_string()
            )
            db.execute("GRANT khp_api TO runtime")
            db.execute("CREATE ROLE worker LOGIN")
            db.execute("GRANT khp_worker TO worker")
        yield owner
    finally:
        # The full run checkpoints more than 100 disposable databases on Windows.
        subprocess.run([*ctl, "-t", "300", "-m", "fast", "stop"], check=True)


@pytest.fixture(scope="session")
def migrated_template(cluster: URL) -> str:
    """Run every migration against a fresh database once, before any synthetic rows exist."""
    template = "empty_" + secrets.token_hex(8)
    with psycopg.connect(cluster.render_as_string(hide_password=False), autocommit=True) as db:
        db.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(template)))
    with pytest.MonkeyPatch.context() as env:
        env.delenv("KHP_MIGRATION_PASSWORD_FILE", raising=False)
        env.delenv("KHP_MIGRATION_DATABASE_URL_FILE", raising=False)
        env.setenv(
            "KHP_MIGRATION_DATABASE_URL",
            cluster.set(database=template).render_as_string(hide_password=False),
        )
        command.upgrade(Config("alembic.ini"), "head")
    return template


@pytest.fixture
def database(cluster: URL, migrated_template: str, monkeypatch: pytest.MonkeyPatch) -> URL:
    name = "test_" + secrets.token_hex(8)
    admin = cluster.set(database=name)
    api = admin.set(username="runtime", password=secrets.token_hex(24))
    worker = admin.set(username="worker", password=secrets.token_hex(24))
    ingest = admin.set(username="ingest", password=secrets.token_hex(24))
    with psycopg.connect(cluster.render_as_string(hide_password=False), autocommit=True) as db:
        db.execute(
            sql.SQL("CREATE DATABASE {} TEMPLATE {}").format(
                sql.Identifier(name), sql.Identifier(migrated_template)
            )
        )
        db.execute(sql.SQL("ALTER ROLE runtime PASSWORD {}").format(sql.Literal(api.password)))
        db.execute(sql.SQL("ALTER ROLE worker PASSWORD {}").format(sql.Literal(worker.password)))
        db.execute(sql.SQL("ALTER ROLE ingest PASSWORD {}").format(sql.Literal(ingest.password)))
    for role, url in [("MIGRATION", admin), ("API", api), ("WORKER", worker), ("INGEST", ingest)]:
        monkeypatch.delenv("KHP_" + role + "_PASSWORD_FILE", raising=False)
        monkeypatch.delenv("KHP_" + role + "_DATABASE_URL_FILE", raising=False)
        monkeypatch.setenv(
            "KHP_" + role + "_DATABASE_URL", url.render_as_string(hide_password=False)
        )
    return admin


@pytest.fixture
async def studio(database: URL, tmp_path):
    from sqlalchemy.ext.asyncio import create_async_engine

    from khp.app import create_app
    from khp.config import Settings, database_url
    from khp.core import DB
    from khp.operator import initialize

    engine = create_async_engine(
        database.set(drivername="postgresql+psycopg"), hide_parameters=True
    )
    async with engine.begin() as conn:
        temp = await initialize(DB(conn), "example.admin", "Synthetic operator")
    app = create_app(Settings(database_url(), storage=tmp_path / "private", reserve_floor=0))
    try:
        yield app, temp, engine
    finally:
        await app.state.engine.dispose()
        await engine.dispose()
