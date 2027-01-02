"""One host-wide worker reservation. Never hold a connection while a child runs."""

import asyncio
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from .core import DB

Work = Literal["inspection", "preview", "embedding", "chat", "text_image", "reference_image"]
Memory = Literal["unmeasured", "low", "sufficient"]
CAP_MIB: dict[Work, int] = {
    "embedding": 512,
    "chat": 2048,
    "text_image": 2560,
    "reference_image": 3584,
}
MAX_SECONDS: dict[Work, int] = {
    "embedding": 75,
    "chat": 120,
    "preview": 2400,
    "inspection": 900,
    "text_image": 960,
    "reference_image": 960,
}
RESERVE_MIB = 1024
LIVE = (
    "epoch=:epoch AND pulse>clock_timestamp()-interval '30 seconds' AND until_at>clock_timestamp()"
)
URGENT = """SELECT 1 FROM media.preview_sections s
 JOIN media.plan_windows w ON s.workspace_id=w.workspace_id AND s.id=w.section_id
 JOIN media.playback_plans p ON w.workspace_id=p.workspace_id AND w.plan_id=p.id
 JOIN org.workspaces o ON o.id=p.workspace_id AND o.policy=p.policy
 WHERE w.urgent AND p.expires_at>clock_timestamp() AND s.storage_key IS NULL
 AND s.failure IS NULL AND s.due<=clock_timestamp() LIMIT 1"""


class Busy(Exception):
    """Roll back the prospective claim without consuming an attempt."""


def memory() -> tuple[int, int] | None:
    try:
        lines = Path("/proc/meminfo").read_text("ascii").splitlines()
        fields = {}
        for line in lines:
            label, *values = line.split()
            if label in ("MemAvailable:", "SwapFree:") and len(values) == 2 and values[1] == "kB":
                fields[label] = int(values[0])
        return fields["MemAvailable:"] // 1024, fields["SwapFree:"]
    except (OSError, ValueError, KeyError):
        return None


def capacity(kind: Work, sample: tuple[int, int] | None) -> Memory:
    # Use the lower of the measured idle and ten-user lows even during quiet hours.
    if kind not in CAP_MIB:
        return "sufficient"
    try:
        low = int(os.environ.get("KHP_INFERENCE_FLOOR_MIB", "0"))
    except ValueError:
        return "unmeasured"
    if not sample or low <= 0:
        return "unmeasured"
    return "sufficient" if min(low, sample[0]) >= CAP_MIB[kind] + RESERVE_MIB else "low"


def largest_profile() -> str:
    sample = memory()
    for kind in reversed(CAP_MIB):
        if kind != "chat" and capacity(kind, sample) == "sufficient":
            return kind
    return capacity("embedding", sample)


@dataclass
class Lease:
    epoch: int
    kind: Work
    swap_free: int
    lost: bool = False
    pressure: bool = False
    uncertain: bool = False

    async def current(self, db: DB) -> bool:
        return not self.lost and bool(
            await db.optional(
                "SELECT epoch FROM ops.compute_slot WHERE " + LIVE + " FOR UPDATE", epoch=self.epoch
            )
        )

    async def monitor(self, engine: AsyncEngine) -> None:
        while True:
            await asyncio.sleep(3 if self.kind in CAP_MIB else 8)
            try:
                async with asyncio.timeout(8), engine.begin() as conn:
                    db = DB(conn)
                    if not await db.optional(
                        "UPDATE ops.compute_slot SET pulse=clock_timestamp() WHERE "
                        + LIVE
                        + " RETURNING epoch",
                        epoch=self.epoch,
                    ):
                        self.lost = True
                        return
                    if self.kind in CAP_MIB:
                        sample = memory()
                        if (
                            not sample
                            or sample[0] < RESERVE_MIB
                            or sample[1] < self.swap_free
                            or await db.optional(URGENT)
                        ):
                            self.pressure = True
            except (TimeoutError, SQLAlchemyError):
                self.lost = True
                return

    @asynccontextmanager
    async def running(self, engine: AsyncEngine) -> AsyncIterator[None]:
        monitor = asyncio.create_task(self.monitor(engine))
        try:
            yield
        except asyncio.CancelledError:
            self.uncertain = True
            raise
        finally:
            monitor.cancel()
            with suppress(asyncio.CancelledError):
                await monitor
            # A disconnected child may be alive until its hard limit. Do not overlap it.
            if not self.uncertain:
                async with engine.begin() as conn:
                    await DB(conn).run(
                        """UPDATE ops.compute_slot SET kind=NULL,pulse=NULL,until_at=NULL
                       WHERE epoch=:epoch""",
                        epoch=self.epoch,
                    )


async def acquire(db: DB, kind: Work) -> Lease:
    sample = memory() if kind in CAP_MIB else None
    if capacity(kind, sample) != "sufficient" or (kind != "preview" and await db.optional(URGENT)):
        raise Busy()
    row = await db.optional(
        """UPDATE ops.compute_slot SET kind=:kind,epoch=epoch+1,
       pulse=clock_timestamp(),until_at=clock_timestamp()+make_interval(secs=>:ttl)
       WHERE until_at IS NULL OR until_at<=clock_timestamp() RETURNING epoch""",
        kind=kind,
        ttl=MAX_SECONDS[kind],
    )
    if not row:
        raise Busy()
    return Lease(row["epoch"], kind, sample[1] if sample else 0)
