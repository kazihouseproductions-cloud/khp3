"""Private control channel. No socket owns a pooled connection between checks."""

import asyncio
import secrets
from contextlib import suppress
from typing import Literal
from urllib.parse import urlparse
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import Field, ValidationError
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from .core import COOKIE, DB, Ctx, Id, Model, Problem, Result, Version, digest, load_user
from .leases import disconnect
from .participants import Control, Presence
from .replay import QueryStreams, Replay, catch_up, permitted
from .sheet_live import Change, Frame, Room, exchange, frames

router = APIRouter(tags=["live"])


class Connect(Model):
    connection_id: Id


class Ticket(Model):
    ticket: str = Field(repr=False)
    expires_in: int


class Hello(Connect):
    kind: Literal["connect"]
    ticket: str = Field(min_length=43, max_length=43, repr=False)
    policy_version: Version


class Notice(Model):
    kind: Literal[
        "ready",
        "session.closed",
        "policy.changed",
        "resync",
        "message.created",
        "message.changed",
        "message.retracted",
        "conversation.read",
        "notification.changed",
    ]


@router.get("/changes", operation_id="getChanges")
async def changes(ctx: Ctx, query: QueryStreams) -> Result[Replay]:
    return ctx.result(await catch_up(ctx, query.cursor))


@router.post("/live-tickets", operation_id="createLiveTicket")
async def issue(ctx: Ctx, body: Connect) -> Result[Ticket]:
    secret = secrets.token_urlsafe(32)
    await ctx.db.run(
        "DELETE FROM auth.live_tickets WHERE expires_at<=now() OR (session_id=:s AND connection_id=:c)",
        s=ctx.user["session_id"],
        c=body.connection_id,
    )
    await ctx.db.run(
        """INSERT INTO auth.live_tickets(token_digest,session_id,connection_id)
        VALUES(:key,:s,:c)""",
        key=digest(secret),
        s=ctx.user["session_id"],
        c=body.connection_id,
    )
    return ctx.result(Ticket(ticket=secret, expires_in=30))


async def authorize(
    engine: AsyncEngine, token: str, hello: Hello | None
) -> tuple[UUID, UUID, int, int] | None:
    async with engine.begin() as conn:
        db = DB(conn)
        w = await db.one("SELECT id,policy,event_no FROM org.workspaces FOR SHARE")
        user = await load_user(db, w["id"], token)
        if not user or user["restricted"]:
            return None
        if hello:
            used = await db.optional(
                """DELETE FROM auth.live_tickets WHERE token_digest=:key AND connection_id=:c
                AND session_id=:s AND expires_at>clock_timestamp() RETURNING session_id""",
                key=digest(hello.ticket),
                c=hello.connection_id,
                s=user["session_id"],
            )
            if not used:
                return None
        return user["person_id"], user["session_id"], w["policy"], w["event_no"]


@router.websocket("/live", name="connectLive")
async def live(ws: WebSocket) -> None:
    origin = ws.app.state.settings.origin
    engine: AsyncEngine = ws.app.state.engine
    token = ws.cookies.get(COOKIE, "")
    presence: Presence = ws.app.state.presence
    room: Room | None = None
    if (
        ws.headers.get("origin") != origin
        or ws.headers.get("host") != urlparse(origin).netloc
        or ws.query_params
        or not token
    ):
        await ws.close(code=4403)
        return
    try:
        if not await authorize(engine, token, None):
            await ws.close(code=4401)
            return
        await ws.accept()
        raw = await asyncio.wait_for(ws.receive_text(), timeout=5)
        if len(raw) > 1024:
            await ws.close(code=4400)
            return
        hello = Hello.model_validate_json(raw)
        first = await authorize(engine, token, hello)
        if not first:
            await ws.close(code=4403)
            return
        person, session, policy, sequence = first
        if str(policy) != hello.policy_version:
            await ws.send_json(Notice(kind="resync").model_dump())
            await ws.close()
            return
        await ws.send_json(Notice(kind="ready").model_dump())
        backlog = False
        while True:
            frame: Frame | None = None
            try:
                message = await asyncio.wait_for(
                    ws.receive(), timeout=0.02 if backlog else (0.5 if room else 1)
                )
                if message["type"] == "websocket.disconnect":
                    return
                payload = message.get("text")
                if not payload or len(payload.encode()) > 65536:
                    await ws.close(code=4400)
                    return
                frame = frames.validate_json(payload)
            except TimeoutError:
                pass
            current = await authorize(engine, token, None)
            if not current or (person, session) != current[:2]:
                await ws.send_json(Notice(kind="session.closed").model_dump())
                await ws.close(code=4401)
                return
            if current[2] != policy:
                async with engine.begin() as conn:
                    db = DB(conn)
                    workspace = await db.one("SELECT id FROM org.workspaces")
                    await db.scope(workspace["id"], person)
                    foreign = await db.optional(
                        """SELECT 1 FROM ops.outbox WHERE sequence>:seq AND sequence<=:end
                         AND actor<>org.actor() AND kind='policy.changed' LIMIT 1""",
                        seq=sequence,
                        end=current[3],
                    )
                if foreign:
                    await ws.send_json(Notice(kind="policy.changed").model_dump())
                    await ws.close()
                    return
            if room or frame:
                try:
                    room, replies = await exchange(engine, token, session, room, frame, presence)
                    backlog = bool(replies and replies[-1]["type"] == "catch_up")
                    for reply in replies:
                        await asyncio.wait_for(ws.send_json(reply), timeout=5)
                except Problem as err:
                    if err.status == 401:
                        await ws.close(code=4401)
                        return
                    if isinstance(frame, Control) and err.code in (
                        "missing_target",
                        "position_changed",
                        "sequence_gap",
                        "stale_room",
                    ):
                        if hasattr(frame, "gesture"):
                            await ws.send_json(
                                {
                                    "type": "expired",
                                    "v": 1,
                                    "room": str(frame.room),
                                    "generation": frame.generation,
                                    "gesture": str(frame.gesture),
                                }
                            )
                        continue
                    if (
                        isinstance(frame, Change)
                        and room
                        and err.code in ("target_busy", "expired_reservation", "position_changed")
                    ):
                        await ws.send_json(
                            {
                                "type": "blocked",
                                "code": err.code,
                                "v": 1,
                                "room": str(room.id),
                                "document": str(room.key),
                                "generation": room.generation,
                                "changeId": str(frame.changeId),
                            }
                        )
                        continue
                    kind = "denied" if err.status in (403, 404) else "conflict"
                    await ws.send_json(
                        {
                            "v": 1,
                            "type": kind,
                            "code": err.code,
                            "document": str(room.key) if room else None,
                        }
                    )
                    if room:
                        presence.remove(room.id)
                        await disconnect(engine, room.id)
                    room, backlog = None, False
            if current[3] != sequence:
                async with engine.begin() as conn:
                    db = DB(conn)
                    workspace = await db.one("SELECT id FROM org.workspaces FOR SHARE")
                    await db.scope(workspace["id"], person)
                    notices = await permitted(db, person, sequence, current[3], hints=True)
                for notice in notices:
                    await ws.send_json(Notice(kind=notice["kind"]).model_dump())
            _, _, policy, sequence = current
    except WebSocketDisconnect:
        return
    except (KeyError, TimeoutError, ValidationError):
        await ws.close(code=4400)
    except SQLAlchemyError:
        await ws.close(code=1013)
    finally:
        if room:
            presence.remove(room.id)
            with suppress(SQLAlchemyError, TimeoutError):
                async with asyncio.timeout(3):
                    await disconnect(engine, room.id)
