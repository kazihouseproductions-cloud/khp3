"""Create NEW seven-day staging secrets only. Run on an approved staging host."""

import base64
import hmac
import json
import os
import secrets
import shutil
import subprocess
import time
from pathlib import Path


def encode(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=")


def token(key, collection, access):
    claims = {
        "exp": int(time.time()) + 7 * 86400,
        "access": [{"collection": collection, "access": access}],
    }
    data = encode(b'{"alg":"HS256","typ":"JWT"}') + b"." + encode(json.dumps(claims).encode())
    return data + b"." + encode(hmac.digest(key.encode(), data, "sha256"))


def prepare(path):
    # Docker Compose file secrets are bind mounts. Protect their parent on the host.
    os.umask(0o077)
    path.mkdir(mode=0o700, exist_ok=False)
    for name in ("postgres", "migration", "api", "worker"):
        (path / name).write_text(secrets.token_hex(32))
    openssl = shutil.which("openssl") or "C:/Program Files/Git/usr/bin/openssl.exe"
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
            "7",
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
    for scope, collection in (
        ("project", "khp3_project_sources_bge_en_1"),
        ("preference", "khp3_personal_preferences_bge_en_1"),
    ):
        for suffix, access in (("read", "r"), ("write", "rw")):
            (path / (scope + "_" + suffix)).write_bytes(token(key, collection, access))
    if os.name == "posix":
        for file in path.iterdir():
            file.chmod(0o444)


if __name__ == "__main__":
    prepare(Path(__file__).resolve().parent / "private")
