"""TLS-only attendance inbox. Never attach these routes to the Portal app."""

import json
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import timedelta
from hmac import compare_digest
from pathlib import Path
from uuid import UUID

from fastapi import FastAPI, Request, Response
from pydantic import Field, ValidationError, model_validator
from sqlalchemy import RowMapping
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import create_async_engine

from .config import database_url
from .core import DB, Model, Problem, now, require
from .reader_wire import BatchReceipt, Key, Packet, SyncRequest


class Credentials(Model):
    keys: list[Key] = Field(min_length=1, max_length=2)

    @model_validator(mode="after")
    def unique(self) -> "Credentials":
        if len({k.reader_id for k in self.keys}) != len(self.keys) or len(
            {k.token for k in self.keys}
        ) != len(self.keys):
            raise ValueError("Duplicate key")
        return self

    def authenticate(self, request: Request) -> UUID:
        require(
            request.url.scheme == "https"
            and not request.query_params
            and all(
                h not in request.headers
                for h in ("cookie", "origin", "forwarded", "x-forwarded-proto")
            ),
            403,
        )
        require(request.headers.getlist("x-collector-version") == ["1"], 422)
        auth = request.headers.getlist("authorization")
        require(len(auth) == 1, 401)
        bound = None
        for key in self.keys:
            if compare_digest(auth[0].encode(), b"Bearer " + key.token.get_secret_value().encode()):
                bound = key.reader_id
        if not bound:
            raise Problem(401, "invalid_key")
        return bound


async def source(db: DB, reader: UUID) -> RowMapping:
    await db.run("SELECT set_config('khp.reader',:reader,true)", reader=str(reader))
    await db.run(
        "SELECT pg_advisory_xact_lock(hashtextextended(CAST(:reader AS text),0))",
        reader=str(reader),
    )
    return await db.one(
        "SELECT workspace_id,serial FROM attendance.readers WHERE enabled AND id=:reader",
        reader=reader,
    )


ROWS = """jsonb_to_recordset(CAST(:rows AS jsonb)) AS t(pin text,local timestamp,instant timestamptz,
        state smallint,verification smallint)"""


async def preserve(db: DB, workspace: UUID, part: Packet) -> int:
    if not part.rows:
        return 0
    args = {
        "reader": part.reader_id,
        "workspace": workspace,
        "run": part.run_id,
        "rows": json.dumps([r.model_dump(mode="json") for r in part.rows]),
    }
    result = await db.one(
        """WITH added AS (
       INSERT INTO attendance.punch_events(workspace_id,reader_id,run_id,pin,raw_local,instant,raw_state,verification)
       SELECT :workspace,:reader,:run,pin,local,instant,state,verification FROM """
        + ROWS
        + """
       ON CONFLICT(reader_id,pin,raw_local,raw_state) DO NOTHING RETURNING id)
       SELECT count(*) AS n FROM added""",
        **args,
    )
    # Join after insertion to retain divergent verification methods without editing a punch.
    await db.run(
        """INSERT INTO attendance.reader_exceptions(workspace_id,reader_id,event_id,run_id,verification,reason)
       SELECT :workspace,:reader,e.id,:run,t.verification,
          CASE WHEN t.verification<>e.verification THEN 'verification_changed'
               WHEN e.instant>now() THEN 'future' ELSE 'unverified' END
       FROM """
        + ROWS
        + """ JOIN attendance.punch_events e ON
         e.reader_id=:reader AND e.pin=t.pin AND e.raw_local=t.local AND e.raw_state=t.state
       WHERE e.run_id=:run OR e.verification<>t.verification ON CONFLICT DO NOTHING""",
        **args,
    )
    return int(result["n"])


async def record(db: DB, part: Packet) -> BatchReceipt:
    reader = await source(db, part.reader_id)
    require(part.serial == reader["serial"], 403)
    digest = part.digest()
    keys = {
        "reader": part.reader_id,
        "run": part.run_id,
        "batch": part.batch_id,
        "ordinal": part.ordinal,
    }
    previous = await db.optional(
        """SELECT * FROM attendance.sync_batches
        WHERE reader_id=:reader AND id=:batch""",
        **keys,
    )
    receipt = BatchReceipt(
        reader_id=part.reader_id,
        run_id=part.run_id,
        batch_id=part.batch_id,
        digest=digest,
        marker=part.marker,
        accepted=0,
        duplicates=0,
    )
    if previous:
        require(previous["digest"] == digest, 409)
        receipt.accepted = previous["accepted"]
        receipt.duplicates = previous["duplicates"]
        return receipt
    require(part.read_at <= now() + timedelta(minutes=2), 422)
    run = await db.optional(
        """SELECT * FROM attendance.sync_runs
        WHERE reader_id=:reader AND id=:run FOR UPDATE""",
        **keys,
    )
    w = reader["workspace_id"]
    if not run:
        require(part.ordinal == 0, 409)
        if part.request_id:
            require(
                await db.optional(
                    """SELECT id FROM attendance.sync_requests
               WHERE reader_id=:reader AND id=:request AND finished_at IS NULL
               AND (frozen_at IS NULL OR frozen_at>=:read_at)""",
                    **keys,
                    request=part.request_id,
                    read_at=part.read_at,
                ),
                409,
            )
        run = await db.one(
            """INSERT INTO attendance.sync_runs
          (workspace_id,reader_id,id,request_id,attempt,read_at,before_count,after_count,scanned,total,capacity)
          VALUES(:w,:reader,:run,:request,:attempt,:read_at,:before,:after,:scanned,:total,:capacity)
          RETURNING *""",
            **keys,
            w=w,
            request=part.request_id,
            attempt=part.attempt,
            read_at=part.read_at,
            before=part.before,
            after=part.after,
            scanned=part.scanned,
            total=part.total,
            capacity=part.capacity,
        )
    require(
        run["state"] == "partial"
        and run["next_part"] == part.ordinal
        and (
            run["attempt"],
            run["read_at"],
            run["request_id"],
            run["before_count"],
            run["after_count"],
            run["scanned"],
            run["total"],
            run["capacity"],
        )
        == (
            part.attempt,
            part.read_at,
            part.request_id,
            part.before,
            part.after,
            part.scanned,
            part.total,
            part.capacity,
        ),
        409,
    )
    covered = run["accepted"] + run["duplicates"] + len(part.rows)
    require(covered <= part.total and (part.marker != "complete" or covered == part.total), 409)
    receipt.accepted = await preserve(db, w, part)
    receipt.duplicates = len(part.rows) - receipt.accepted
    await db.run(
        """INSERT INTO attendance.sync_batches(reader_id,run_id,id,ordinal,digest,marker,accepted,duplicates)
       VALUES(:reader,:run,:batch,:ordinal,:digest,:marker,:a,:d)""",
        **keys,
        digest=digest,
        marker=part.marker,
        a=receipt.accepted,
        d=receipt.duplicates,
    )
    state = "partial" if part.marker == "rows" else part.marker
    await db.run(
        """UPDATE attendance.sync_runs SET accepted=accepted+:a,duplicates=duplicates+:d,
        next_part=next_part+1,state=:state,failure=:failure,
        finished_at=CASE WHEN :state='partial' THEN NULL ELSE clock_timestamp() END
        WHERE reader_id=:reader AND id=:run""",
        **keys,
        a=receipt.accepted,
        d=receipt.duplicates,
        state=state,
        failure=part.failure,
    )
    if state != "partial" and part.request_id:
        await db.run(
            """UPDATE attendance.sync_requests SET finished_at=clock_timestamp()
         WHERE reader_id=:reader AND id=:request AND finished_at IS NULL""",
            **keys,
            request=part.request_id,
        )
    return receipt


def create_inbox(config: Credentials | None = None) -> FastAPI:
    if config is None:
        try:
            config = Credentials.model_validate_json(Path("/run/secrets/reader_keys").read_bytes())
        except (OSError, ValueError):
            raise RuntimeError("Invalid collector configuration") from None
    credentials = config
    engine = create_async_engine(
        database_url("INGEST"),
        hide_parameters=True,
        pool_size=2,
        max_overflow=0,
        pool_pre_ping=True,
        pool_timeout=5,
        connect_args={
            "options": "-c search_path=pg_catalog -c statement_timeout=15000 -c lock_timeout=5000"
        },
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            await engine.dispose()

    app = FastAPI(
        lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False
    )
    app.state.engine = engine

    @app.middleware("http")
    async def boundary(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        try:
            request.state.reader = credentials.authenticate(request)
            response = await call_next(request)
        except Problem as exc:
            response = Response(status_code=exc.status)
        except ValidationError:
            response = Response(status_code=422)
        except IntegrityError:
            response = Response(status_code=409)
        except SQLAlchemyError:
            response = Response(status_code=503)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/jobs", operation_id="collectorJobs")
    async def jobs(request: Request) -> list[SyncRequest]:
        reader = request.state.reader
        async with engine.begin() as conn:
            db = DB(conn)
            await source(db, reader)
            rows = await db.all(
                """SELECT id,reader_id FROM attendance.sync_requests
                WHERE reader_id=:reader AND finished_at IS NULL AND frozen_at IS NULL""",
                reader=reader,
            )
        return [SyncRequest.model_validate(dict(row)) for row in rows]

    @app.post("/sync", operation_id="collectorSync")
    async def sync(request: Request) -> BatchReceipt:
        require(request.headers.get("content-type") == "application/json", 415)
        body = bytearray()
        async for chunk in request.stream():
            require(len(body) + len(chunk) <= 160_000, 413)
            body.extend(chunk)
        part = Packet.model_validate_json(body)
        require(part.reader_id == request.state.reader, 403)
        require(
            body == part.wire() and request.headers.getlist("x-batch-digest") == [part.digest()],
            422,
        )
        async with engine.begin() as conn:
            result = await record(DB(conn), part)
        return result

    return app
