"""Create one isolated Windows Docker Desktop preview. No production data or outside ports."""

import argparse
import hashlib
import json
import os
import secrets
import subprocess
from pathlib import Path

from container_check import DOCKER, ROOT, SOURCE
from vector_check import vector_config

PROFILE = "6c34bc20d828cd02ae8e5485b586db946c4a9832b5cfcef2438bd84539a7ca86"
FILES = {
    "bge/model.onnx": "828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35",
    "bge/tokenizer.json": "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66",
    "qwen/Qwen3-1.7B-Q4_K_M.gguf": "b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897",
}
ORIGIN = "http://localhost:4385"
INIT = """
import asyncio
from khp.operator import DB, initialize, database_url, create_async_engine
async def main():
    engine=create_async_engine(database_url('MIGRATION'))
    async with engine.begin() as connection:
        code=await initialize(DB(connection),'preview.admin','Preview Admin')
    await engine.dispose()
    print(code)
asyncio.run(main())
"""
INDEX = """
from pathlib import Path
import sys,time
from pydantic import SecretStr
from khp.vectors import PrivateHTTP,COLLECTIONS
client=PrivateHTTP(SecretStr(sys.stdin.read().strip()),Path('/run/secrets/vector_ca'))
for _ in range(30):
    try:
        client.call('GET','/collections',{})
        break
    except OSError:
        time.sleep(1)
else:
    raise RuntimeError('Unreachable')
for name in COLLECTIONS.values():
    client.call('PUT','/collections/'+name,{'vectors':{'size':384,'distance':'Cosine'},'shard_number':1})
"""


def verify(models):
    for rel, digest in FILES.items():
        target = models / rel
        if target.is_symlink() or not target.is_file():
            raise RuntimeError("Missing approved model")
        with target.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != digest:
                raise RuntimeError("Unapproved model")


def attach_edge(folder, config):
    (folder / "edge.conf").write_bytes((SOURCE / "preview-nginx.conf").read_bytes())
    services = config["services"]
    services["api"].pop("ports", None)
    services["api"]["networks"] = ["private", "ingress"]
    config["networks"].update({"ingress": {"internal": True}, "loopback": {}})
    services["edge"] = {
        "image": "nginx@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce",
        "ports": ["127.0.0.1:4385:8080"],
        "networks": ["loopback", "ingress"],
        "depends_on": {"api": {"condition": "service_healthy"}},
        "entrypoint": ["nginx", "-g", "daemon off;"],
        "user": "101:101",
        "restart": "no",
        "read_only": True,
        "cap_drop": ["ALL"],
        "security_opt": ["no-new-privileges:true"],
        "cpus": 0.25,
        "mem_limit": "64m",
        "pids_limit": 20,
        "tmpfs": ["/tmp:rw,noexec,nosuid,nodev,size=16m"],
        "volumes": ["./edge.conf:/etc/nginx/nginx.conf:ro"],
        "logging": {"driver": "none"},
    }


def configure(folder, models, credential):
    verify(models)
    if credential and (not credential.is_file() or models in credential.parents):
        raise ValueError("Provide a separate key file")
    options = {
        **os.environ,
        "KHP_DATA_ROOT": models.as_posix(),
        "KHP_BGE_PROFILE": PROFILE,
        "KHP_PREVIEW_ORIGIN": ORIGIN,
        "KHP_INFERENCE_FLOOR_MIB": "3072",
    }
    if credential:
        options["KHP_OPENAI_KEY_FILE"] = credential.as_posix()
    command = [*DOCKER, "--env-file", str(SOURCE / ".env.example")]
    for filename in (
        "compose.yaml",
        "compose.vectors.yaml",
        "compose.search.yaml",
        "compose.chat.yaml",
        *(["compose.preview-openai.yaml"] if credential else []),
    ):
        command.extend(["-f", str(SOURCE / filename)])
    config = json.loads(
        subprocess.check_output(
            [
                *command,
                "--profile",
                "vectors",
                "--profile",
                "maintenance",
                "config",
                "--format",
                "json",
            ],
            cwd=ROOT,
            env=options,
        )
    )
    services = config["services"]
    folder.mkdir(exist_ok=False, parents=True)
    extra, key = vector_config(folder, days=7, lifetime=7 * 86400)
    services.update(extra["services"])
    for name, svc in services.items():
        for setting in ("profiles", "ports", "build"):
            svc.pop(setting, None)
        svc["restart"] = "no"
        if name in ("relay", "embedding", "qwen"):
            # Compose JSON can normalize the numeric zero to null. Keep core dumps disabled.
            svc["ulimits"] = {"core": 0}
        if name not in {"vectors", "db"}:
            image = {
                "api": "portal",
                "operator": "portal",
                "verify": "worker",
                "relay": "cloud_preview",
            }.get(name, name)
            svc["image"] = "khp3-preview-" + image + ":local"
    for service in ("verify", "operator"):
        services[service]["profiles"] = ["maintenance"]
    (folder / "init.sh").write_bytes(
        (SOURCE / "init-roles.sh").read_bytes().replace(b"\r\n", b"\n")
    )
    (folder / "blocked.txt").write_text("synthetic compromised password\n")
    services["db"]["volumes"] = [
        "db:/var/lib/postgresql",
        "./init.sh:/docker-entrypoint-initdb.d/01-roles.sh:ro",
    ]
    services["api"]["environment"]["KHP_TRUSTED_PROXY"] = ""
    services["api"]["volumes"] = [
        "./blocked.txt:/etc/khp/blocked.txt:ro",
        "parts:/storage/parts",
        "objects:/storage/objects:ro",
        "search:/run/khp-search:ro",
        "dialog-socket:/run/khp-dialog:ro",
        *(["cloud-socket:/run/khp-cloud:ro"] if credential else []),
    ]
    services["worker"]["volumes"] = [
        "parts:/storage/parts",
        "objects:/storage/objects",
        "encoder:/run/khp-embed:ro",
        "search:/run/khp-search",
        "dialog-socket:/run/khp-dialog",
        "model-socket:/run/khp-qwen:ro",
    ]
    services["embedding"]["volumes"] = [
        (models / "bge").as_posix() + ":/models:ro",
        "encoder:/run/khp-embed",
    ]
    services["qwen"]["volumes"] = [
        (models / "qwen").as_posix() + ":/models:ro",
        "model-socket:/run/khp-qwen",
    ]
    for name in ("postgres", "migration", "api", "worker"):
        (folder / name).write_text(secrets.token_hex(32))
    mounts = {k: {"file": "./" + k} for k in config["secrets"]}
    if credential:
        mounts["openai"] = {"file": credential.as_posix()}
    assert [
        n
        for n, s in services.items()
        if any(
            (x == "openai" or isinstance(x, dict) and x["source"] == "openai")
            for x in s.get("secrets", [])
        )
    ] == (["relay"] if credential else [])
    project = "khp3-preview-" + secrets.token_hex(4)
    result = {
        "name": project,
        "services": services,
        "secrets": mounts,
        "networks": {"private": {"internal": True}, "vectors": {"internal": True}, "outbound": {}},
        "volumes": {
            n: {}
            for n in (
                "db",
                "parts",
                "objects",
                "encoder",
                "search",
                "points",
                "snapshots",
                "model-socket",
                "dialog-socket",
                "cloud-socket",
            )
        },
    }
    if not credential:
        del result["volumes"]["cloud-socket"]
        del result["networks"]["outbound"]
        services["api"]["environment"]["KHP_PREVIEW_ORIGIN"] = ORIGIN
    attach_edge(folder, result)
    (folder / "compose.json").write_text(json.dumps(result, indent=2))
    return key


def start(folder, key):
    base = [*DOCKER, "-f", str(folder / "compose.json")]

    def run(*args, data=None):
        return subprocess.check_output([*base, *args], cwd=folder, input=data, timeout=300)

    run("config", "--quiet")
    run("up", "-d", "--wait", "db", "vectors", "qwen", "embedding", "relay")
    run("run", "--rm", "-T", "operator", "alembic", "upgrade", "head")
    initial = run("run", "--rm", "-T", "operator", "python", "-c", INIT).decode().strip()
    (folder / "initial").write_text(initial, encoding="utf8")
    run("run", "--rm", "-T", "verify", "python", "-c", INDEX, data=key.encode())
    run("up", "-d", "--wait", "api", "worker", "edge")
    print("Preview services ready at", ORIGIN)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("models", type=Path)
    parser.add_argument("credential", type=Path)
    args = parser.parse_args()
    folder = args.folder.resolve()
    start(folder, configure(folder, args.models.resolve(), args.credential.resolve()))
