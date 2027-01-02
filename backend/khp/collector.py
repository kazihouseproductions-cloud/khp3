"""Single private collector. Each reader has an independent producer and FIFO sender."""

import importlib
import logging
import os
import signal
import sqlite3
import ssl
import threading
import time
from http.client import HTTPException, HTTPSConnection
from pathlib import Path
from uuid import UUID

from pydantic import TypeAdapter

from .reader_device import Device, Inventory
from .reader_spool import Spool
from .reader_wire import BatchReceipt, Packet, SyncRequest

ROOT = Path("/spool")
SECRETS = Path("/run/secrets")
log = logging.getLogger("reader")


class Destination:
    def __init__(self, device: Device, trust: Path):
        self.device = device
        self.context = ssl.create_default_context(cafile=str(trust))
        self.context.minimum_version = ssl.TLSVersion.TLSv1_2

    def exchange(self, packet: Packet | None = None) -> bytes:
        headers = {
            "Authorization": "Bearer " + self.device.token.get_secret_value(),
            "X-Collector-Version": "1",
        }
        conn = HTTPSConnection("ingest", 8443, context=self.context, timeout=12)
        try:
            if packet is None:
                conn.request("GET", "/jobs", headers=headers)
            else:
                if packet.reader_id != self.device.reader_id:
                    raise ValueError("Invalid destination")
                headers.update(
                    {"Content-Type": "application/json", "X-Batch-Digest": packet.digest()}
                )
                conn.request("POST", "/sync", packet.wire(), headers=headers)
            result = conn.getresponse()
            if result.status != 200:
                raise OSError("Ingest refused request")
            body = result.read(4097)
            if len(body) > 4096:
                raise OSError("Invalid ingest response")
            return body
        finally:
            conn.close()

    def job(self) -> UUID | None:
        jobs = TypeAdapter(list[SyncRequest]).validate_json(self.exchange())
        if not jobs:
            return None
        if len(jobs) != 1 or jobs[0].reader_id != self.device.reader_id:
            raise ValueError("Unexpected job")
        return jobs[0].id

    def send(self, packet: Packet) -> BatchReceipt:
        return BatchReceipt.model_validate_json(self.exchange(packet))


def poll(spool: Spool, remote: Destination, stop: threading.Event) -> None:
    due = 0.0
    while not stop.is_set():
        start = time.monotonic()
        job = None
        try:
            job = remote.job()
        except (OSError, HTTPException, ValueError):
            log.warning("%s job check unavailable", spool.device.office)
        try:
            if job is not None and spool.capture(job):
                due = start + 300
            elif start >= due:
                spool.capture()
                due = start + 300
        except (OSError, ValueError, sqlite3.Error):
            log.error("%s capture could not be persisted", spool.device.office)
        stop.wait(max(1, start + 15 - time.monotonic()))


def upload(spool: Spool, remote: Destination, stop: threading.Event) -> None:
    while not stop.is_set():
        try:
            if not spool.deliver(remote.send):
                stop.wait(2)
        except (OSError, HTTPException, ValueError, sqlite3.Error):
            log.warning("%s delivery retained for retry", spool.device.office)
            stop.wait(15)


def supervise(device: Device, stop: threading.Event) -> None:
    while not stop.is_set():
        try:
            spool = Spool(ROOT, device)
            remote = Destination(device, SECRETS / "reader_ca")
            sender = threading.Thread(target=upload, args=(spool, remote, stop), daemon=True)
            sender.start()
            poll(spool, remote, stop)
            sender.join(15)
            return
        except (OSError, ValueError, RuntimeError, sqlite3.Error):
            log.error("%s collector configuration unavailable", device.office)
            stop.wait(60)


def main() -> None:
    os.umask(0o077)
    try:
        inventory = Inventory.model_validate_json((SECRETS / "devices").read_bytes())
    except (OSError, ValueError):
        raise SystemExit("Invalid reader configuration") from None
    stop = threading.Event()
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: stop.set())
    # The target is Linux. Keep the same exclusive file lock for the process lifetime.
    fcntl = importlib.import_module("fcntl")
    with (ROOT / "collector.lock").open("ab") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        threads = [
            threading.Thread(target=supervise, args=(device, stop)) for device in inventory.devices
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()


if __name__ == "__main__":
    main()
