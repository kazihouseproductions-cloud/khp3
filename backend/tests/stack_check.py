"""Deploy the optional retrieval path into the disposable, host-port-free Docker exercise."""

import json
import os
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from container_check import DOCKER, ROOT, SOURCE, rehearsal
from vector_check import vector_config


def attach_search(path, config):
    extra, key = vector_config(path)
    for family in ("networks", "secrets", "services", "volumes"):
        assert not set(config[family]).intersection(extra[family])
        config[family].update(extra[family])
    services = config["services"]
    args = [*DOCKER, "--env-file", str(SOURCE / ".env.example")]
    for file in (
        "compose.yaml",
        "compose.vectors.yaml",
        "compose.search.yaml",
        "compose.journal.yaml",
        "compose.recovery.yaml",
    ):
        args.extend(["-f", str(SOURCE / file)])
    command = [*args, "--profile", "vectors", "config", "--format", "json"]
    merged = json.loads(
        subprocess.check_output(
            command,
            cwd=ROOT,
            env={
                **os.environ,
                "KHP_BGE_PROFILE": "e" * 64,
                "KHP_BACKUP_ROOT": "/isolated/no-real-mount",
            },
        )
    )
    original = merged["services"]
    assert all(not x.get("ports") for x in services.values())
    # Exercise the real archive command using only the disposable cluster's volume.
    db = services["db"]
    db["command"] = original["db"]["command"]
    assert "archive_mode=on" in db["command"]
    db["environment"]["KHP_WAL_DIR"] = "/var/lib/postgresql/test-wal"
    db["volumes"].append("./archive-wal.sh:/etc/khp/archive-wal.sh:ro")
    (path / "archive-wal.sh").write_bytes(
        (SOURCE / "archive-wal.sh").read_bytes().replace(b"\r\n", b"\n")
    )
    with (path / "init.sh").open("ab") as init:
        init.write(b'\nmkdir -m 700 "$KHP_WAL_DIR"\n')
    encoder = original["embedding"]
    assert (
        encoder["network_mode"] == "none"
        and not encoder.get("secrets")
        and not encoder.get("ports")
    )
    for field in ("profiles", "build", "volumes"):
        encoder.pop(field, None)
    # Some Compose versions serialize a zero-valued ulimit as an empty object.
    if encoder["ulimits"].get("core") == {}:
        encoder["ulimits"]["core"] = 0
    encoder.update(
        image="khp3-embedding-test:local", restart="no", volumes=["encoder:/run/khp-embed"]
    )
    encoder["tmpfs"].append("/models:rw,nosuid,nodev,noexec,size=16m,uid=12003")
    # Use the same offline fixture in the profile calculator and in the networkless service.
    fixture = (
        "__name__='test_fixture'\n"
        + Path(__file__).with_name("embedding_check.py").read_text(encoding="utf8")
        + "\nfixture()\n"
    )
    digest = (
        subprocess.check_output(
            [
                *DOCKER[:3],
                "run",
                "--rm",
                "--network",
                "none",
                "--read-only",
                "--cap-drop=ALL",
                "--security-opt",
                "no-new-privileges",
                "--memory",
                "512m",
                "--cpus=1",
                "--tmpfs",
                encoder["tmpfs"][-1],
                "--tmpfs",
                "/tmp:rw,nosuid,noexec,nodev,size=16m",
                encoder["image"],
                "python",
                "-c",
                fixture + "print(embed_server.profile())",
            ],
            timeout=90,
        )
        .decode()
        .strip()
    )
    assert re.fullmatch("[0-9a-f]{64}", digest)
    encoder["command"] = ["python", "-c", fixture + "asyncio.run(embed_server.serve())"]
    services["embedding"] = encoder
    for name in ("api", "worker", "embedding"):
        services[name]["environment"]["KHP_BGE_PROFILE"] = digest
    services["api"]["environment"]["KHP_JOURNAL_KEY_FILE"] = "/run/secrets/journal"
    services["api"]["secrets"].append("journal")
    config["secrets"]["journal"] = {"file": "./journal"}
    (path / "journal").write_bytes(os.urandom(32))
    config["volumes"].update(encoder={}, search={})
    services["api"]["volumes"].append("search:/run/khp-search:ro")
    worker = services["worker"]
    worker["networks"] = original["worker"]["networks"]
    worker["secrets"] = original["worker"]["secrets"]
    worker["volumes"].extend(["encoder:/run/khp-embed:ro", "search:/run/khp-search"])
    worker["environment"]["KHP_INFERENCE_FLOOR_MIB"] = "1536"
    assert (
        set(worker["networks"]) == {"private", "vectors"}
        and "vectors" not in services["api"]["networks"]
    )
    return key


def prepare_search(path, base, key):
    subprocess.run(
        [
            *base,
            "exec",
            "-T",
            "--user",
            "postgres",
            "db",
            "psql",
            "-X",
            "--no-password",
            "-v",
            "ON_ERROR_STOP=1",
            "-d",
            "khp3",
            "-c",
            "SELECT pg_switch_wal()",
        ],
        check=True,
        cwd=path,
        timeout=30,
        stdout=subprocess.DEVNULL,
    )
    subprocess.run([*base, "up", "-d", "vectors", "embedding"], cwd=path, check=True, timeout=120)
    subprocess.run(
        [
            *base,
            "run",
            "-T",
            "--rm",
            "verify",
            "python",
            "-c",
            Path(__file__).with_name("container_vector.py").read_text(encoding="utf8"),
        ],
        input=key.encode(),
        cwd=path,
        check=True,
        timeout=120,
    )


if __name__ == "__main__":
    with TemporaryDirectory(prefix="khp3-stack-") as folder:
        rehearsal(Path(folder), search=True)
