"""Synthetic reader to the isolated Node smoke server. No hardware, device library or external route."""
import os
import sys
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy" / "collector"))
from collector import DHAKA, Spool, synchronize, Transport

if os.environ.get("PORTAL_MODE") != "staging":
    raise SystemExit("Use the protected service test runner")
secret = Path(os.environ["PORTAL_COLLECTOR_TOKEN_FILE"]).read_text()
transport = Transport(secret, loopback_port=os.environ["PORTAL_COLLECTOR_PORT"])
job, = transport()
assert job["id"] == "ogopogo"
clock = int(sys.argv[1])
rows = [
    SimpleNamespace(user_id="026", punch=code, status=15,
                    timestamp=datetime.fromtimestamp((clock - ms) / 1000, DHAKA).replace(tzinfo=None))
    for code, ms in [(0, 60000), (1, 30000)]
]
queue = Spool(":memory:")
try:
    ok = synchronize("ogopogo", {"start": "2025-01-01"}, queue, transport,
                     job["request"], read=lambda _: rows)
    if not ok or transport() or queue.db.execute("SELECT count(*) FROM punches WHERE sent=1").fetchone()[0] != 2:
        raise RuntimeError("Reader transport did not acknowledge the pair")
finally:
    queue.db.close()
print("PASS simulated Python reader to protected Node service over loopback")
