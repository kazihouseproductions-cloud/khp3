"""Read the attendance log only. Never consult profiles to reconstruct a missing PIN."""

import importlib
import struct
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from ipaddress import IPv4Address, IPv4Network
from typing import Literal, Protocol

from pydantic import Field, model_validator

from .core import DHAKA, Model, now
from .reader_wire import Failure, Key, Office, Punch, Serial

ATTENDANCE = 13  # pyzk.const.CMD_ATTLOG_RRQ
ENTRY = struct.Struct("<H24sBIB8s")
PRIVATE = tuple(IPv4Network(s) for s in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))


class Device(Key):
    office: Office
    address: IPv4Address = Field(repr=False)
    port: Literal[4370]
    serial: Serial = Field(repr=False)
    model: Serial
    start: date
    comm_key: int = Field(ge=0, le=999999999, repr=False)

    @model_validator(mode="after")
    def private(self) -> "Device":
        if (
            not any(self.address in subnet for subnet in PRIVATE)
            or not date(2000, 1, 1) <= self.start <= now().astimezone(DHAKA).date()
        ):
            raise ValueError("Invalid reader configuration")
        return self


class Inventory(Model):
    devices: list[Device] = Field(min_length=2, max_length=2)

    @model_validator(mode="after")
    def distinct(self) -> "Inventory":
        for name in ("reader_id", "office", "address", "serial", "token"):
            if len({getattr(device, name) for device in self.devices}) != 2:
                raise ValueError("Repeated reader identifier")
        return self


class Link(Protocol):
    records: int
    rec_cap: int

    def get_device_name(self) -> str: ...
    def get_serialnumber(self) -> str: ...
    def get_time(self) -> datetime: ...
    def read_sizes(self) -> bool: ...
    def read_with_buffer(self, command: int) -> tuple[bytes, int]: ...
    def disconnect(self) -> bool: ...


def connect(device: Device) -> Link:
    driver = importlib.import_module("zk").ZK
    link: Link = driver(
        str(device.address),
        port=device.port,
        password=device.comm_key,
        timeout=15,
        ommit_ping=True,
        force_udp=False,
        verbose=False,
    ).connect()
    return link


@dataclass
class Snapshot:
    before: int = 0
    after: int = 0
    scanned: int = 0
    capacity: int | None = None
    failure: Failure | None = None
    rows: tuple[Punch, ...] = ()


class Rejected(Exception):
    def __init__(self, reason: Failure):
        self.reason = reason


def decode(data: bytes, count: int) -> tuple[Punch, ...]:
    expected = count * ENTRY.size
    if len(data) != 4 + expected or struct.unpack_from("<I", data)[0] != expected:
        raise Rejected("invalid_rows")
    rows = []
    for _, raw, verify, packed, state, _ in ENTRY.iter_unpack(memoryview(data)[4:]):
        pin, _, padding = raw.partition(b"\0")
        if padding.strip(b"\0"):
            raise Rejected("invalid_rows")
        days, seconds = divmod(packed, 86400)
        months, day = divmod(days, 31)
        year, month = divmod(months, 12)
        local = datetime(2000 + year, month + 1, day + 1) + timedelta(seconds=seconds)
        rows.append(
            Punch(
                pin=pin.decode("ascii").strip(),
                local=local.isoformat(),
                instant=local.replace(tzinfo=DHAKA),
                state=state,
                verification=verify,
            )
        )
    return tuple(rows)


def check(link: Link, device: Device) -> tuple[int, int | None]:
    if (
        link.get_serialnumber().strip() != device.serial
        or link.get_device_name().strip() != device.model
    ):
        raise Rejected("identity_mismatch")
    local = link.get_time()
    if local.tzinfo is not None or abs(now() - local.replace(tzinfo=DHAKA)) > timedelta(minutes=2):
        raise Rejected("clock_drift")
    # A short size response in the pinned driver can otherwise leave a stale count.
    link.records = -1
    link.rec_cap = -1
    if not link.read_sizes() or not 0 <= link.records <= 100_000:
        raise Rejected("unstable_count")
    capacity = link.rec_cap or None
    if capacity is not None and not link.records <= capacity <= 10_000_000:
        raise Rejected("unstable_count")
    return link.records, capacity


def snapshot(device: Device, opener: Callable[[Device], Link] = connect) -> Snapshot:
    snap = Snapshot()
    try:
        link = opener(device)
        try:
            snap.before, snap.capacity = check(link, device)
            if snap.before:
                data, reported = link.read_with_buffer(ATTENDANCE)
                if reported != len(data):
                    raise Rejected("invalid_rows")
                snap.rows = decode(data, snap.before)
                snap.scanned = len(snap.rows)
            snap.after, capacity = check(link, device)
            if snap.before != snap.after or snap.capacity != capacity:
                raise Rejected("unstable_count")
        finally:
            link.disconnect()
    except Rejected as exc:
        snap.failure = exc.reason
    except (ValueError, OverflowError, struct.error):
        snap.failure = "invalid_rows"
    except Exception:  # noqa: BLE001 - isolate optional driver exceptions and suppress device details.
        snap.failure = "device_unavailable"
    if snap.failure:
        snap.rows = ()
    return snap
