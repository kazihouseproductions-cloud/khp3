"""Explicit, text-only requests. No retrieval, tools, previous turns or automatic retries."""

import asyncio
import re
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, StringConstraints
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from . import compute
from .config import ORIGIN, Settings
from .core import DB, Context, Model, Problem, require
from .embedding import call
from .semantic import SECRET

Provider = Literal["qwen", "openai"]
Prompt = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
WORKER = Path("/run/khp-dialog/worker.sock")
LOCAL = Path("/run/khp-qwen/model.sock")
EXTERNAL = Path("/run/khp-cloud/relay.sock")
SENSITIVE = re.compile(
    r"(?i)(?:\bsk-[a-z0-9_-]{12,}|-----BEGIN |https?://|[\w.+-]+@[\w.-]+|<\|[^>]+\|>|[\x00-\x08\x0b\x0c\x0e-\x1f])"
)


class Input(Model):
    prompt: Prompt = Field(repr=False)


class Output(Model):
    answer: str = Field(min_length=1, max_length=4000, repr=False)


def safe(prompt: str) -> bool:
    return not (SECRET.search(prompt) or SENSITIVE.search(prompt)) and len(prompt.encode()) <= 1200


def available(ctx: Context) -> list[Provider]:
    config: Settings = ctx.request.app.state.settings
    result: list[Provider] = []
    if config.local_chat:
        result.append("qwen")
    if ctx.admin and (config.dsm_openai or (config.staging_openai and config.origin != ORIGIN)):
        result.append("openai")
    return result


class Gate:
    """Single API process. Retain only recent request IDs and admission times."""

    def __init__(self) -> None:
        self.seen: dict[UUID, tuple[Provider, float]] = {}
        self.running: set[Provider] = set()

    @asynccontextmanager
    async def admit(self, provider: Provider, rid: UUID) -> AsyncIterator[None]:
        now = time.monotonic()
        self.seen = {k: v for k, v in self.seen.items() if now - v[1] < 3600}
        require(rid not in self.seen, 409, "duplicate_chat")
        recent = [now - when for name, when in self.seen.values() if name == provider]
        if (
            provider in self.running
            or sum(t < 60 for t in recent) >= 6
            or len(recent) >= (30 if provider == "openai" else 120)
        ):
            raise Problem(429, "chat_limit")
        self.running.add(provider)
        self.seen[rid] = (provider, now)
        try:
            yield
        finally:
            self.running.discard(provider)


async def generate(provider: Provider, payload: Input) -> Output:
    try:
        async with asyncio.timeout(100 if provider == "qwen" else 40):
            return await call(WORKER if provider == "qwen" else EXTERNAL, payload, Output)
    except (ValueError, EOFError, OSError):
        raise Problem(503, "chat_unavailable") from None


async def dispatch(data: bytes, slot: asyncio.Lock, engine: AsyncEngine) -> bytes:
    payload = Input.model_validate_json(data)
    if not safe(payload.prompt) or slot.locked():
        raise ValueError("Unavailable")
    try:
        async with slot:
            async with engine.begin() as conn:
                lease = await compute.acquire(DB(conn), "chat")
            async with lease.running(engine):
                job = asyncio.create_task(call(LOCAL, payload, Output))
                try:
                    async with asyncio.timeout(94):
                        while not job.done():
                            await asyncio.wait((job,), timeout=0.5)
                            if lease.pressure or lease.lost:
                                raise compute.Busy()
                        reply = job.result()
                except (compute.Busy, OSError, EOFError, ValueError):
                    lease.uncertain = True
                    raise
                finally:
                    job.cancel()
                    await asyncio.gather(job, return_exceptions=True)
                async with engine.begin() as conn:
                    if lease.pressure or not await lease.current(DB(conn)):
                        raise compute.Busy()
                return reply.model_dump_json().encode()
    except (compute.Busy, SQLAlchemyError):
        raise ValueError("Unavailable") from None
