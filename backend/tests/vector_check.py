"""Exercise real Qdrant with generated credentials and arbitrary unit vectors, no host ports."""

import base64
import hmac
import json
import secrets
import shutil
import subprocess
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory

from container_check import DOCKER, ROOT, SOURCE


def encode(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")


def test_token(key, collection, access, lifetime=600):
    # Disposable test issuer for the new, network-isolated instance only.
    claims = {
        "exp": int(time.time()) + lifetime,
        "access": [{"collection": collection, "access": access}],
    }
    body = encode(b'{"alg":"HS256","typ":"JWT"}') + b"." + encode(json.dumps(claims).encode())
    return body + b"." + encode(hmac.digest(key.encode(), body, "sha256"))


def vector_config(path, *, days=1, lifetime=600):
    command = [
        *DOCKER,
        "--env-file",
        str(SOURCE / ".env.example"),
        "-f",
        str(SOURCE / "compose.yaml"),
        "-f",
        str(SOURCE / "compose.vectors.yaml"),
        "--profile",
        "vectors",
        "config",
        "--format",
        "json",
    ]
    source = json.loads(subprocess.check_output(command, cwd=ROOT))
    vector = source["services"]["vectors"]
    assert not vector.get("ports") and set(vector["networks"]) == {"vectors"}
    assert source["networks"]["vectors"]["internal"]
    assert all(
        "vectors" not in svc["networks"]
        for name, svc in source["services"].items()
        if name not in {"worker", "vectors"}
    )
    vector.update(volumes=["points:/qdrant/storage", "snapshots:/qdrant/snapshots"], restart="no")
    vector.pop("profiles", None)
    worker = source["services"]["worker"]
    credentials = [s for s in worker["secrets"] if s["source"] != "worker"]
    assert "worker" in {s["source"] for s in worker["secrets"]}
    assert {s["source"] for s in credentials} == {
        "project_read",
        "project_write",
        "preference_read",
        "preference_write",
        "vector_ca",
    }
    checker = {
        "image": worker["image"],
        "networks": ["vectors"],
        "secrets": credentials,
        "read_only": True,
        "cap_drop": ["ALL"],
        "security_opt": ["no-new-privileges:true"],
    }
    files = {s["source"] for s in credentials + vector["secrets"]}
    config = {
        "services": {"vectors": vector, "verify": checker},
        "networks": {"vectors": {"internal": True}},
        "volumes": {"points": {}, "snapshots": {}},
        "secrets": {k: {"file": "./" + k} for k in files},
    }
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
            "vector_tls",
            "-out",
            "vector_cert",
            "-days",
            str(days),
            "-subj",
            "/CN=vectors",
            "-addext",
            "subjectAltName=DNS:vectors",
        ],
        cwd=path,
        check=True,
        stderr=subprocess.PIPE,
    )
    shutil.copyfile(path / "vector_cert", path / "vector_ca")
    key = secrets.token_urlsafe(48)
    (path / "vector_config").write_text(
        "service:\n  api_key: " + json.dumps(key) + "\n", encoding="ascii"
    )
    for prefix, name in [
        ("project", "khp3_project_sources_bge_en_1"),
        ("preference", "khp3_personal_preferences_bge_en_1"),
    ]:
        for suffix, access in [("read", "r"), ("write", "rw")]:
            (path / (prefix + "_" + suffix)).write_bytes(test_token(key, name, access, lifetime))
    return config, key


def rehearsal(path):
    config, key = vector_config(path)
    (path / "test.json").write_text(json.dumps(config))
    base = [
        *DOCKER,
        "--project-name",
        "khp3-vectors-" + secrets.token_hex(8),
        "-f",
        str(path / "test.json"),
    ]

    def execute(*args, data=None):
        subprocess.run([*base, *args], cwd=path, check=True, input=data, timeout=120)

    try:
        execute("up", "-d", "vectors")
        execute(
            "run",
            "-T",
            "--rm",
            "verify",
            "python",
            "-c",
            Path(__file__).with_name("container_vector.py").read_text(encoding="utf8"),
            data=key.encode(),
        )
    except subprocess.CalledProcessError:
        output = subprocess.check_output([*base, "logs", "--tail", "12", "vectors"], cwd=path)
        print(output.decode(errors="replace").replace(key, "[redacted]"))
        raise SystemExit("Isolated vector rehearsal failed") from None
    finally:
        execute("down", "--volumes", "--timeout", "8")


if __name__ == "__main__":
    with TemporaryDirectory(prefix="khp3-vector-test-") as folder:
        rehearsal(Path(folder))
