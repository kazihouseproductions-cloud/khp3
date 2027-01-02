import json
import secrets
import struct
from datetime import date, datetime, timedelta
from ipaddress import IPv4Address
from uuid import uuid4

import pytest
from pydantic import SecretStr, ValidationError

from khp.core import DHAKA, now
from khp.reader_device import Device, Inventory, Snapshot, snapshot
from khp.reader_spool import Spool
from khp.reader_wire import BatchReceipt, Punch


def configured(n=1):
    return Device(
        reader_id=uuid4(),
        serial="simulation-" + str(n),
        model="fixture",
        office="Ogopogo" if n == 1 else "Mayapur",
        address=IPv4Address(0x0A000000 + n),
        port=4370,
        comm_key=0,
        start=date(2025, 1, 1),
        token=SecretStr(secrets.token_urlsafe(32)),
    )


class Simulated:
    def __init__(self, device):
        self.serial = device.serial
        self.model = device.model
        self.connected = True
        self.drift = timedelta()
        self.counts = iter([1, 1])
        self.requests = []
        t = (((2025 - 2000) * 12 + 1) * 31 + 26) * 86400 + 65
        self.log = struct.pack("<IH24sBIB8s", 40, 7, b"00079", 3, t, 4, b"")

    def get_serialnumber(self):
        return self.serial

    def get_device_name(self):
        return self.model

    def get_time(self):
        return now().astimezone(DHAKA).replace(tzinfo=None) + self.drift

    def read_sizes(self):
        self.records = next(self.counts)
        self.rec_cap = 500
        return True

    def read_with_buffer(self, command):
        self.requests.append(command)
        return self.log, len(self.log)

    def disconnect(self):
        self.connected = False
        return True


def test_log_only():
    device = configured()
    fake = Simulated(device)
    snap = snapshot(device, lambda _: fake)
    assert not fake.connected and fake.requests == [13]
    assert snap.scanned == 1 and snap.before == snap.after and snap.capacity == 500
    row = snap.rows[0]
    assert row.local == "2025-02-27T00:01:05" and row.instant.utcoffset() == timedelta(hours=6)
    assert row.pin == "00079" and row.verification == 3 and row.state == 4
    for field, change, reason in [
        ("serial", "another", "identity_mismatch"),
        ("model", "different", "identity_mismatch"),
        ("drift", timedelta(minutes=4), "clock_drift"),
        ("counts", iter([1, 2]), "unstable_count"),
        ("log", struct.pack("<I", 16) + bytes(16), "invalid_rows"),
        ("log", fake.log[:-1], "invalid_rows"),
    ]:
        fake = Simulated(device)
        setattr(fake, field, change)
        result = snapshot(device, lambda _, link=fake: link)
        assert result.failure == reason and not result.rows and not fake.connected
        if reason in ("identity_mismatch", "clock_drift"):
            assert not fake.requests


def test_configuration():
    one, two = configured(), configured(2)
    valid = Inventory(devices=[one, two])
    data = {
        "devices": [
            {**d.model_dump(mode="json"), "token": d.token.get_secret_value()}
            for d in valid.devices
        ]
    }
    assert Inventory.model_validate_json(json.dumps(data)) == valid
    assert str(one.address) not in repr(one) and one.serial not in repr(one)
    for address in ["127.0.0.1", "192.0.2.1", "169.254.1.2"]:
        with pytest.raises(ValidationError):
            Device.model_validate_json(json.dumps({**data["devices"][0], "address": address}))
    with pytest.raises(ValidationError):
        Inventory(devices=[one, one])


def simulated_rows(count):
    local = datetime(2025, 1, 1)
    rows = []
    for i in range(count):
        stamp = local + timedelta(seconds=i)
        rows.append(
            Punch(
                pin=str(i).zfill(6),
                instant=stamp.replace(tzinfo=DHAKA),
                local=stamp.isoformat(),
                state=0,
                verification=1,
            )
        )
    return Snapshot(before=count, after=count, scanned=count, rows=tuple(rows))


def ack(packet):
    return BatchReceipt(
        reader_id=packet.reader_id,
        batch_id=packet.batch_id,
        run_id=packet.run_id,
        marker=packet.marker,
        digest=packet.digest(),
        accepted=len(packet.rows),
        duplicates=0,
    )


def test_restart_and_retry(tmp_path):
    device = configured()
    spool = Spool(tmp_path, device)
    rows = simulated_rows(501)
    calls = []
    request = uuid4()

    def read(device):
        calls.append(device)
        return rows

    assert spool.capture(request, read) and not spool.capture(request, read) and len(calls) == 2
    lost = []

    def timeout(part):
        lost.append(part)
        raise TimeoutError()

    with pytest.raises(TimeoutError):
        spool.deliver(timeout)
    spool = Spool(tmp_path, device)
    with pytest.raises(ValueError):
        spool.deliver(lambda part: ack(part).model_copy(update={"accepted": 499}))
    with pytest.raises(ValueError):
        spool.deliver(lambda part: ack(part).model_copy(update={"run_id": uuid4()}))
    assert not spool.capture(request, read)
    assert spool.capture(None, read) and len(calls) == 3
    sent = []

    def receipt(part):
        sent.append(part)
        return ack(part)

    while spool.deliver(receipt):
        pass
    assert [p.marker for p in sent] == ["rows", "rows", "complete", "complete"]
    assert [len(p.rows) for p in sent] == [500, 1, 0, 0] and sent[0] == lost[0]
    assert sent[-1].total == 0 and sent[-1].scanned == 501
    assert sent[0].rows[0].pin == "000000"
    with spool.session() as db:
        assert db.execute("SELECT count(*) FROM acknowledged").fetchone()[0] == 4
    with pytest.raises(ValueError):
        Spool(tmp_path, device.model_copy(update={"serial": "other"}))


def test_independent_offices_and_backfill(tmp_path):
    left = Spool(tmp_path, configured())
    right = Spool(tmp_path, configured(2))

    def offline(_):
        raise TimeoutError()

    left.capture(read=lambda d: snapshot(d, offline))
    with pytest.raises(TimeoutError):
        left.deliver(offline)
    passes = iter([simulated_rows(1), simulated_rows(2)])
    right.capture(read=lambda _: next(passes))
    right.capture(read=lambda _: simulated_rows(2))
    sent = []

    def receipt(part):
        sent.append(part)
        return ack(part)

    while right.deliver(receipt):
        pass
    assert [p.marker for p in sent] == ["failed", "rows", "complete"]
    assert sent[0].failure == "unstable_count" and sent[1].total == 2
    left.deliver(receipt)
    assert sent[-1].failure == "device_unavailable"
