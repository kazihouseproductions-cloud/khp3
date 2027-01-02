import asyncio
import re
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from http import HTTPStatus
from urllib.parse import urlparse
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import create_async_engine
from starlette.exceptions import HTTPException

from . import (
    access,
    alerts,
    assistant,
    attendance,
    attendance_review,
    batches,
    bindings,
    boards,
    branches,
    calendars,
    cases,
    cashbook,
    chat,
    checklist,
    connections,
    delegations,
    delivery,
    desks,
    device_journal,
    dialogue,
    directory,
    discussions,
    dispatch,
    drafts,
    entries,
    expenses,
    exports,
    facts,
    feedback,
    files,
    gallery,
    generation,
    groups,
    image_sequences,
    jobs,
    ledger,
    library,
    live,
    locations,
    message_links,
    navigation,
    performance,
    pictures,
    planning,
    plans,
    playback,
    production,
    projects,
    publications,
    readers,
    relationships,
    roles,
    schedule,
    sessions,
    shoots,
    source_work,
    sources,
    space_views,
    studio,
    subscriptions,
    takes,
    task_planning,
    task_reviews,
    tasks,
    tool_access,
    undo,
    uploads,
    workflow,
    working,
)
from .config import Settings, database_url
from .core import DB, Problem
from .participants import Presence
from .security import record_failures


def problem(request: Request, error: Problem) -> Response:
    return JSONResponse(
        {
            "type": "urn:khp3:problem:" + error.code.replace("_", "-"),
            "title": HTTPStatus(error.status).phrase,
            "status": error.status,
            "code": error.code,
            "trace_id": request.state.trace,
            "retryable": error.status in (429, 503),
            **(
                {"missing_frames": error.frames}
                if isinstance(error, image_sequences.FrameGap)
                else {}
            ),
        },
        status_code=error.status,
        media_type="application/problem+json",
        headers={"Retry-After": str(error.retry)} if error.retry else {},
    )


async def check_request(request: Request, settings: Settings) -> None:
    if request.headers.get("host") != urlparse(settings.origin).netloc:
        raise Problem(400, "invalid_host")
    if not request.url.path.startswith("/api/"):
        return
    if "as" in request.query_params:
        raise Problem(400, "actor_selector")
    if request.method == "OPTIONS":
        return
    if request.method not in ("GET", "HEAD"):
        if request.headers.get("origin") != settings.origin:
            raise Problem(403, "invalid_origin")
        if (
            request.method == "PATCH"
            and request.url.path.startswith("/api/v1/uploads/")
            and request.url.path.endswith("/content")
        ):
            return
        limit = 1024 * 1024
        parts = []
        async for part in request.stream():
            limit -= len(part)
            if limit < 0:
                raise Problem(413, "too_large")
            if part:
                parts.append(part)
        if parts and request.headers.get("content-type", "").split(";")[0] != "application/json":
            raise Problem(415, "json_required")
        request._body = b"".join(parts)


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or Settings(database_url())
    engine = create_async_engine(
        config.url,
        pool_size=5,
        max_overflow=1,
        pool_timeout=5,
        pool_pre_ping=True,
        hide_parameters=True,
        connect_args={
            "options": "-c search_path=pg_catalog -c statement_timeout=15000 -c lock_timeout=5000"
        },
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        async def expire_panels() -> None:
            while True:
                await asyncio.sleep(15)
                app.state.panels.expire()

        expiry = asyncio.create_task(expire_panels())
        corrections = asyncio.create_task(dispatch.supervise(engine))
        try:
            yield
        finally:
            expiry.cancel()
            corrections.cancel()
            await asyncio.gather(expiry, corrections, return_exceptions=True)
            app.state.panels.entries.clear()
            await engine.dispose()

    app = FastAPI(
        title="KHP Portal",
        version="1.0.0",
        lifespan=lifespan,
        openapi_url=None,
        docs_url=None,
        redoc_url=None,
        redirect_slashes=False,
    )
    app.state.engine = engine
    app.state.panels = assistant.Panels()
    app.state.chat_gate = dialogue.Gate()
    app.state.presence = Presence()
    app.state.settings = config
    for router in [
        sessions.router,
        device_journal.router,
        studio.router,
        sources.router,
        source_work.router,
        connections.router,
        shoots.router,
        publications.router,
        playback.router,
        groups.router,
        image_sequences.router,
        subscriptions.router,
        access.router,
        directory.router,
        discussions.router,
        drafts.router,
        expenses.router,
        exports.router,
        ledger.router,
        assistant.router,
        facts.router,
        navigation.router,
        performance.router,
        pictures.router,
        planning.router,
        plans.router,
        production.router,
        projects.router,
        workflow.router,
        roles.router,
        tasks.router,
        task_planning.router,
        task_reviews.router,
        batches.router,
        boards.router,
        bindings.router,
        takes.router,
        branches.router,
        tool_access.router,
        entries.router,
        space_views.router,
        calendars.router,
        chat.router,
        alerts.router,
        attendance.router,
        attendance_review.router,
        readers.router,
        relationships.router,
        cashbook.router,
        cases.router,
        schedule.router,
        checklist.router,
        delivery.router,
        desks.router,
        delegations.router,
        live.router,
        locations.router,
        message_links.router,
        jobs.router,
        uploads.router,
        working.router,
        undo.router,
        files.router,
        feedback.router,
        dispatch.router,
        gallery.router,
        generation.router,
        library.router,
    ]:
        app.include_router(router, prefix="/api/v1")

    @app.exception_handler(Problem)
    async def handle_problem(request: Request, error: Problem) -> Response:
        if request.method not in {"GET", "HEAD"}:
            async with engine.begin() as conn:
                db = DB(conn)
                await record_failures(db, getattr(request.state, "failures", []))
                await db.audit(
                    request.scope["route"].operation_id,
                    error.code,
                    actor=getattr(request.state, "actor", None),
                    w=getattr(request.state, "workspace", None),
                    rid=getattr(request.state, "rid", None),
                )
        return problem(request, error)

    @app.exception_handler(RequestValidationError)
    async def invalid(request: Request, error: RequestValidationError) -> Response:
        return problem(request, Problem(422, "invalid_input"))

    @app.exception_handler(HTTPException)
    async def rejected(request: Request, error: HTTPException) -> Response:
        return problem(request, Problem(error.status_code, "unavailable"))

    @app.middleware("http")
    async def boundary(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request.state.trace = uuid4().hex
        try:
            await check_request(request, config)
            response = await call_next(request)
        except Problem as err:
            response = problem(request, err)
        except IntegrityError:
            response = problem(request, Problem(409, "conflict"))
        except SQLAlchemyError:
            response = problem(request, Problem(503, "database_unavailable", 2))
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        if "Content-Security-Policy" not in response.headers:
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' "
                + config.origin.replace("http", "ws", 1)
            )
        return response

    if (config.static / "index.html").is_file():
        # Old development hashes may share the build directory. Serve only the
        # exact entry, stylesheet and fonts named by the active Portal shell.
        def current_assets() -> set[str]:
            html = (config.static / "index.html").read_text(encoding="utf-8")
            return set(
                re.findall(r'(?:href|src)="/assets/([A-Za-z0-9_-]+\.(?:js|css|woff2|ttf))"', html)
            )

        @app.api_route("/assets/{name}", methods=["GET", "HEAD"], include_in_schema=False)
        async def asset(name: str) -> FileResponse:
            if name not in await asyncio.to_thread(current_assets):
                raise HTTPException(status_code=404)
            return FileResponse(config.static / "assets" / name)

        @app.get("/", include_in_schema=False)
        async def shell() -> FileResponse:
            return FileResponse(config.static / "index.html")

    return app
