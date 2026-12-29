"""Read-only ZK collector. One independent loop and durable spool per physical office."""
import json
import os
import re
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, date
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler
from zoneinfo import ZoneInfo

DHAKA = ZoneInfo("Asia/Dhaka")
READERS = ("ogopogo", "mayapur")
INTERVAL = 300


def read_device(config, factory=None):
    if factory is None:
        from zk import ZK
        factory = ZK
    zk = factory(config["address"], port=int(config.get("port", 4370)),
                 password=int(config.get("comm_key", 0)), timeout=15,
                 ommit_ping=True, force_udp=False)
    link = zk.connect()
    try:
        entries = link.get_attendance()
        if len(entries) != getattr(link, "records", len(entries)):
            raise ValueError("Incomplete reader response")
        return entries
    finally:
        link.disconnect()


def normalize(event, first_day):
    stamp = event.timestamp
    local = stamp.replace(tzinfo=DHAKA) if stamp.tzinfo is None else stamp.astimezone(DHAKA)
    if local.date() < first_day:
        return None
    # punch is the direction field. status is the verification method.
    pin, code = str(event.user_id).strip(), int(event.punch)
    if not re.fullmatch("[0-9]{1,16}", pin) or not 0 <= code <= 255:
        raise ValueError("Check device record format")
    return (pin, int(local.timestamp() * 1000), code)


class Spool:
    def __init__(self, path):
        self.db = sqlite3.connect(path)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("""CREATE TABLE IF NOT EXISTS punches(
            pin TEXT, at INTEGER, code INTEGER, sent INTEGER DEFAULT 0,
            PRIMARY KEY(pin,at,code))""")
        self.db.execute("CREATE INDEX IF NOT EXISTS unsent ON punches(sent,at)")

    def collect(self, rows, start):
        clean = True
        with self.db:
            for event in rows:
                try:
                    row = normalize(event, start)
                except (TypeError, AttributeError, ValueError, OverflowError):
                    clean = False
                    continue
                if row:
                    self.db.execute("INSERT OR IGNORE INTO punches(pin,at,code) VALUES(?,?,?)", row)
        return clean

    def flush(self, send, reader, at, failed, ticket=None):
        count = 0
        while True:
            part = self.db.execute("SELECT pin,at,code FROM punches WHERE sent=0 ORDER BY at LIMIT 500").fetchall()
            if not part:
                break
            data = [dict(zip(("pin", "at", "code"), row)) for row in part]
            receipt = send({"reader": reader, "readAt": at, "rows": data})
            if receipt.get("accepted", 0) + receipt.get("duplicates", 0) != len(part):
                raise ValueError("Check batch receipt")
            with self.db:
                self.db.executemany("UPDATE punches SET sent=1 WHERE pin=? AND at=? AND code=?", part)
            count += len(part)
        send({"reader": reader, "readAt": at, "complete": not failed,
              "failed": failed, "request": ticket})
        return count


def synchronize(reader, config, spool, send, ticket=None, read=read_device):
    try:
        entries = read(config)
        failed = not spool.collect(entries, date.fromisoformat(config["start"]))
    except Exception as error:
        failed = True
        print(reader, "read failed", type(error).__name__, flush=True)
    total = spool.flush(send, reader, int(time.time() * 1000), failed, ticket)
    print(reader, "needs attention" if failed else "read complete", total, "delivered", flush=True)
    return not failed


class Transport:
    def __init__(self, token, *, loopback_port=None):
        self.url = "http://portal:4319" if loopback_port is None else "http://127.0.0.1:" + str(int(loopback_port))
        self.client = build_opener(ProxyHandler({}))
        self.token = token
        if len(token) < 32:
            raise ValueError("Missing collector secret")

    def __call__(self, data=None):
        req = Request(self.url + ("/jobs" if data is None else "/sync"),
                      data=None if data is None else json.dumps(data).encode(),
                      headers={"Authorization": "Bearer " + self.token,
                               "Content-Type": "application/json"})
        with self.client.open(req, timeout=20) as response:
            return json.load(response)


def monitor(reader, config, send):
    spool = Spool("/queue/" + reader + ".sqlite")
    due = 0
    retry = False
    while True:
        ticket = None
        try:
            ticket = next((x["request"] for x in send() if x["id"] == reader), None)
        except Exception:
            pass  # Keep reading into the spool even while the Portal service is down.
        now = time.monotonic()
        if ticket or now >= due or retry:
            if now >= due:
                due = now + INTERVAL
            try:
                synchronize(reader, config, spool, send, ticket)
                retry = False
            except Exception as error:
                print(reader, "pending delivery", type(error).__name__, flush=True)
                retry = True
        time.sleep(max(1, min(15, due - time.monotonic())))


def main():
    os.umask(0o077)
    config = json.loads(Path("/run/secrets/readers").read_text(encoding="utf-8-sig"))
    token = Path("/run/secrets/collector").read_text(encoding="utf-8").strip()
    if set(config) != set(READERS) or config["ogopogo"]["address"] == config["mayapur"]["address"]:
        raise ValueError("Set both distinct, approved physical office addresses")
    for item in config.values():
        if not item["address"] or date.fromisoformat(item["start"]) > datetime.now(DHAKA).date():
            raise ValueError("Set the approved initial import date and reader address")
    send = Transport(token)
    pool = ThreadPoolExecutor(max_workers=2)
    tasks = [pool.submit(monitor, k, config[k], send) for k in READERS]
    while not any(task.done() for task in tasks):
        time.sleep(10)
    # Restart the process if a worker died, preserving both SQLite queues.
    os._exit(1)


if __name__ == "__main__":
    main()
