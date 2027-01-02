"""Private length-limited, single-request sockets shared by API, worker and encoder."""

import asyncio
import sys
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, StringConstraints

from .core import Model
from .vectors import Reference

ENCODER = Path("/run/khp-embed/encoder.sock")
SEARCH = Path("/run/khp-search/worker.sock")
MAX = 262144
Digest = Annotated[str, StringConstraints(pattern="^[a-f0-9]{64}$")]
Text = Annotated[str, StringConstraints(min_length=1, max_length=1200)]


class Batch(Model):
    profile: Digest
    purpose: Literal["query", "passage"]
    texts: list[Text] = Field(min_length=1, max_length=8, repr=False)


class Vectors(Model):
    profile: Digest
    vectors: list[list[float]] = Field(min_length=1, max_length=8, repr=False)


class Query(Model):
    profile: Digest
    workspace: UUID
    question: Text = Field(repr=False)
    eligible: list[Reference] = Field(min_length=1, max_length=128)


class Ranking(Model):
    hits: list[UUID] = Field(max_length=20)


async def read(reader: asyncio.StreamReader) -> bytes:
    n = int.from_bytes(await reader.readexactly(4), "big")
    if not 0 < n <= MAX:
        raise ValueError("Invalid frame")
    return await reader.readexactly(n)


async def write(writer: asyncio.StreamWriter, value: bytes) -> None:
    if not 0 < len(value) <= MAX:
        raise ValueError("Invalid frame")
    writer.write(len(value).to_bytes(4, "big") + value)
    await writer.drain()


async def call[T: Model](path: Path, request: Model, result: type[T]) -> T:
    if sys.platform != "linux":
        raise OSError("Linux worker only")
    reader, writer = await asyncio.open_unix_connection(path, limit=MAX)
    try:
        await write(writer, request.model_dump_json().encode())
        return result.model_validate_json(await read(reader))
    finally:
        writer.close()
        await writer.wait_closed()


@asynccontextmanager
async def listener(
    path: Path | None, process: Callable[[bytes], Awaitable[bytes]], *, deadline: int = 12
) -> AsyncIterator[None]:
    if path is None:
        yield
        return
    if sys.platform != "linux":
        raise OSError("Linux worker only")
    if path.is_socket():
        path.unlink()
    limit = asyncio.Semaphore(10)

    async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            async with asyncio.timeout(deadline), limit:
                data = await read(reader)
                output = await process(data)
                await write(writer, output)
        except (EOFError, OSError, ValueError):
            pass
        finally:
            writer.close()

    server = await asyncio.start_unix_server(handle, path=path, limit=MAX, backlog=10)
    path.chmod(0o600)
    async with server:
        yield
