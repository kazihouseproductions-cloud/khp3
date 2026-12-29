"""Rehearse the Portal image filesystem without a Docker daemon. No network outside loopback."""
import shlex
import shutil
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="khp-runtime-") as folder:
    target = Path(folder)
    for line in (root / "deploy/Portal.Dockerfile").read_text(encoding="utf-8").splitlines():
        if not line.startswith("COPY "):
            continue
        _, *sources, dest = shlex.split(line)
        destination = (target / dest).resolve()
        assert destination.is_relative_to(target) and dest.endswith("/")
        destination.mkdir(parents=True, exist_ok=True)
        for entry in sources:
            source = (root / entry).resolve()
            assert source.is_relative_to(root / "portal") and source.exists()
            if source.is_dir():
                shutil.copytree(source, destination, dirs_exist_ok=True)
            else:
                shutil.copyfile(source, destination / source.name)
    prohibited = {"data", "node_modules", "portal.json", "preview.mjs", "accounts.json", ".env"}
    for path in target.rglob("*"):
        assert path.name not in prohibited and ".sqlite" not in path.name
    (target / "scripts").mkdir()
    test = "scripts/portal-service-smoke.mjs"
    shutil.copyfile(root / test, target / test)
    subprocess.run(["node", test], cwd=target, check=True)
    print("PASS protected service with the Dockerfile COPY subset and no npm tree")
