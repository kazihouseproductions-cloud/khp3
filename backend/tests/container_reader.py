"""Run INSIDE an isolated collector container. Never initialize a driver connection."""

import socket
import time
from datetime import datetime
from pathlib import Path

from khp.collector import Destination
from khp.core import DHAKA
from khp.reader_device import Inventory, Snapshot
from khp.reader_spool import Spool
from khp.reader_wire import Punch


def exercise():
    try:
        socket.getaddrinfo("db", 5432)
    except socket.gaierror:
        pass
    else:
        raise AssertionError("Collector can resolve the database")
    inventory = Inventory.model_validate_json(Path("/run/secrets/devices").read_bytes())
    first, other = inventory.devices
    target = Destination(first, Path("/run/secrets/reader_ca"))
    for _ in range(30):
        try:
            job = target.job()
            break
        except OSError:
            time.sleep(1)
    else:
        raise AssertionError("Private listener unavailable")
    assert job and not Destination(other, Path("/run/secrets/reader_ca")).job()
    stamp = datetime(2025, 1, 5, 9, 0, tzinfo=DHAKA)
    punch = Punch(pin="00006", instant=stamp, local="2025-01-05T09:00:00", state=4, verification=2)
    fixture = Snapshot(before=1, after=1, scanned=1, rows=(punch,))
    spool = Spool(Path("/spool"), first)
    assert spool.capture(job, lambda _: fixture)
    received = []

    def lose(packet):
        received.append(target.send(packet))
        raise TimeoutError()

    try:
        spool.deliver(lose)
    except TimeoutError:
        pass
    assert target.job() == job
    spool = Spool(Path("/spool"), first)

    def retry(packet):
        answer = target.send(packet)
        assert answer == received[0] and answer.accepted == 1
        return answer

    assert spool.deliver(retry)
    assert spool.deliver(target.send)
    assert not spool.deliver(target.send)
    assert target.job() is None
    print(
        "TLS reader replay, identity, receipt, final marker and database network isolation passed"
    )


if __name__ == "__main__":
    exercise()
