"""Local Docker Desktop rehearsal using a unique internal network and disposable data only."""

import json
import secrets
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "deploy" / "khp3"
DOCKER = ["docker", "--context", "desktop-linux", "compose"]


def simulated_devices(path: Path) -> None:
    openssl = shutil.which("openssl") or (
        "C:/Program Files/Git/usr/bin/openssl.exe" if sys.platform == "win32" else "openssl"
    )
    subprocess.run(
        [
            openssl,
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-keyout",
            "reader_tls",
            "-out",
            "reader_cert",
            "-days",
            "1",
            "-subj",
            "/CN=ingest",
            "-addext",
            "subjectAltName=DNS:ingest",
        ],
        cwd=path,
        check=True,
        stderr=subprocess.PIPE,
    )
    shutil.copyfile(path / "reader_cert", path / "reader_ca")
    keys = [{"reader_id": str(uuid4()), "token": secrets.token_urlsafe(32)} for _ in range(2)]
    devices = [
        {
            **key,
            "address": "10.0.0." + str(i + 1),
            "port": 4370,
            "office": office,
            "model": "fixture",
            "serial": key["reader_id"],
            "comm_key": 0,
            "start": "2025-01-01",
        }
        for i, (office, key) in enumerate(zip(["Ogopogo", "Mayapur"], keys, strict=True))
    ]
    (path / "reader_keys").write_text(json.dumps({"keys": keys}))
    (path / "devices").write_text(json.dumps({"devices": devices}))
    with (path / "init.sh").open("ab") as init:
        init.write(b"""
export TEST_PASSWORD="$(cat /run/secrets/ingest)"
psql -X -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname khp3 <<'SQL'
\\getenv pwd TEST_PASSWORD
ALTER ROLE khp_ingest LOGIN PASSWORD :'pwd';
SQL
unset TEST_PASSWORD
""")


def rehearsal(path: Path, *, search: bool = False) -> None:
    raw = subprocess.check_output(
        [
            *DOCKER,
            "--env-file",
            str(SOURCE / ".env.example"),
            "-f",
            str(SOURCE / "compose.yaml"),
            "-f",
            str(SOURCE / "compose.readers.yaml"),
            "--profile",
            "readers",
            "--profile",
            "maintenance",
            "config",
            "--format",
            "json",
        ],
        cwd=ROOT,
    )
    source = json.loads(raw)
    project = "khp3-test-" + secrets.token_hex(8)
    services = source["services"]
    for service in services.values():
        service.pop("build", None)
        service.pop("ports", None)
        service.pop("profiles", None)
        service["restart"] = "no"
        service.pop("volumes", None)
        assert set(service["networks"]) <= {"private", "receipts"}
    assert set(services["collector"]["networks"]) == {"receipts"}
    services["collector"]["volumes"] = ["spool:/spool"]
    services["db"]["secrets"].append({"source": "ingest", "target": "ingest"})
    services["operator"]["secrets"].append({"source": "reader_keys", "target": "reader_keys"})
    (path / "init.sh").write_bytes((SOURCE / "init-roles.sh").read_bytes().replace(b"\r\n", b"\n"))
    (path / "blocked.txt").write_text("synthetic compromised password\n")
    services["db"]["volumes"] = [
        "db:/var/lib/postgresql",
        "./init.sh:/docker-entrypoint-initdb.d/01-roles.sh:ro",
    ]
    services["api"]["volumes"] = [
        "./blocked.txt:/etc/khp/blocked.txt:ro",
        "parts:/storage/parts",
        "objects:/storage/objects:ro",
    ]
    definitions = path / "synthetic"
    definitions.mkdir()
    marker = b"KHP3 synthetic blocked attachment"
    (definitions / "test.ndb").write_text(
        "Local.Synthetic:0:*:" + marker.hex() + "\n", encoding="ascii"
    )
    services["worker"]["volumes"] = [
        "parts:/storage/parts",
        "objects:/storage/objects",
        "./synthetic:/var/lib/clamav:ro",
    ]
    for key in source["secrets"]:
        (path / key).write_text(secrets.token_hex(32))
    simulated_devices(path)
    config = {
        "services": services,
        "networks": {"private": {"internal": True}, "receipts": {"internal": True}},
        "volumes": {"db": {}, "parts": {}, "objects": {}, "spool": {}},
        "secrets": {k: {"file": "./" + k} for k in source["secrets"]},
    }
    base = [*DOCKER, "--project-name", project, "-f", str(path / "test.json")]
    if search:
        from stack_check import attach_search, prepare_search

        key = attach_search(path, config)
    (path / "test.json").write_text(json.dumps(config))

    def run(*args: str) -> None:
        subprocess.run([*base, *args], check=True, cwd=path, timeout=300)

    try:
        run("up", "-d", "--wait", "db")
        run("run", "--rm", "operator", "alembic", "upgrade", "head")
        initial = subprocess.check_output(
            [
                *base,
                "run",
                "-T",
                "--rm",
                "operator",
                "python",
                "-c",
                """import asyncio
from khp.operator import DB, initialize, database_url, create_async_engine
from pathlib import Path
from khp.ingest import Credentials
async def setup():
    engine=create_async_engine(database_url('MIGRATION'))
    async with engine.begin() as connection:
        password=await initialize(DB(connection),'lab.operator','Synthetic operator')
        keys=Credentials.model_validate_json(Path('/run/secrets/reader_keys').read_bytes())
        db=DB(connection)
        for office,key in zip(('Ogopogo','Mayapur'),keys.keys,strict=True):
            await db.run('INSERT INTO attendance.readers(workspace_id,id,office,serial,enabled) SELECT id,:r,:o,:s,true FROM org.workspaces',
                r=key.reader_id,o=office,s=str(key.reader_id))
        await db.run('INSERT INTO attendance.sync_requests(workspace_id,reader_id,actor) SELECT workspace_id,:r,person_id FROM org.memberships',r=keys.keys[0].reader_id)
    await engine.dispose()
    print(password)
asyncio.run(setup())
""",
            ],
            cwd=path,
            timeout=180,
        )
        if search:
            prepare_search(path, base, key)
        run("up", "-d", "--wait", "--wait-timeout", "140", "api", "worker")
        run("up", "-d", "ingest")
        run(
            "run",
            "-T",
            "--rm",
            "collector",
            "python",
            "-c",
            Path(__file__).with_name("container_reader.py").read_text(encoding="utf-8"),
        )
        run(
            "exec",
            "-T",
            "api",
            "python",
            "-c",
            """import asyncio, http.client, json
from khp.config import database_url
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
async def check_worker():
    engine=create_async_engine(database_url())
    try:
        for _ in range(12):
            async with engine.connect() as conn:
                ok=await conn.scalar(text("SELECT last_seen>now()-interval '45 seconds' FROM ops.worker_contact"))
            if ok:
                print("Database recorded a recent worker pulse")
                return
            await asyncio.sleep(1)
        raise AssertionError("Worker contact unavailable")
    finally:
        await engine.dispose()
asyncio.run(check_worker())
for path in ['/', '/api/v1/session', '/api/v1/bootstrap','/api/v1/admin/status','/health/ready']:
    connection=http.client.HTTPConnection('127.0.0.1',8000,timeout=4)
    connection.request('GET',path,headers={'Host':'portal.synology.me'})
    response=connection.getresponse()
    assert response.status=={'/':200,'/api/v1/session':200,'/api/v1/bootstrap':401,'/api/v1/admin/status':401,'/health/ready':404}[path],(path,response.status)
    if path.endswith('session'):
        assert json.load(response)['data']['state']=='anonymous'
    connection.close()
""",
        )
        run("exec", "-T", "worker", "clamscan", "--version")
        subprocess.run(
            [
                *base,
                "exec",
                "-T",
                "api",
                "python",
                "-c",
                (Path(__file__).with_name("container_transfer.py")).read_text(encoding="utf-8"),
            ],
            input=initial.strip(),
            check=True,
            cwd=path,
            timeout=160,
        )
        run(
            "exec",
            "-T",
            "worker",
            "python",
            "-c",
            """from pathlib import Path
from khp.worker import inspect, Invalid
p=Path('/tmp/test.bin')
p.write_bytes(b'ordinary synthetic attachment')
inspect(p)
p.write_bytes(b'KHP3 synthetic blocked attachment')
try:
    inspect(p)
except Invalid as err:
    assert str(err)=='quarantined'
else:
    raise AssertionError('Test signature was ignored')
print('Local scanner accepted the clean fixture and identified the synthetic marker')
""",
        )
    finally:
        run("down", "--volumes", "--timeout", "8")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="khp3-test-") as root:
        rehearsal(Path(root))
