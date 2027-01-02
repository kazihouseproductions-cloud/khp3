"""Rehearse the installed codec tools in the actual non-root, offline worker image."""

import base64
import json
import subprocess
from pathlib import Path


def rehearse():
    prefix = b"capture=True\n"
    result = subprocess.run(
        [
            "docker",
            "--context",
            "desktop-linux",
            "run",
            "--rm",
            "-i",
            "--network",
            "none",
            "--read-only",
            "--cap-drop=ALL",
            "--security-opt",
            "no-new-privileges",
            "--tmpfs",
            "/tmp:rw,noexec,nosuid,nodev,size=64m",
            "--cpus=0.8",
            "--memory=512m",
            "--pids-limit",
            "96",
            "--entrypoint",
            "python",
            "khp3-worker:local",
            "-",
        ],
        input=prefix + Path(__file__).with_name("codec_check.py").read_bytes(),
        stdout=subprocess.PIPE,
        check=True,
        timeout=240,
    )
    *lines, encoded = result.stdout.splitlines()
    for line in lines:
        print(line.decode())
    return [base64.b64decode(s, validate=True) for s in json.loads(encoded)]


if __name__ == "__main__":
    assert len(rehearse()) == 2
