"""Run the public ASGI application and local-only container health probes."""

import asyncio
import os

import uvicorn
from fastapi import FastAPI, Response
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from .app import create_app
from .config import ORIGIN, Settings, database_url


def probes(public: FastAPI) -> FastAPI:
    health = FastAPI(openapi_url=None, redirect_slashes=False)

    @health.get("/health/live")
    async def live() -> Response:
        return Response(status_code=200)

    @health.get("/health/ready")
    async def ready() -> Response:
        try:
            async with asyncio.timeout(4):
                async with public.state.engine.connect() as conn:
                    valid = (
                        await conn.execute(
                            text("""SELECT EXISTS(SELECT 1 FROM auth.installation)
                       AND NOT (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname=current_user)
                       AND NOT has_table_privilege(current_user,'ops.audit_log','DELETE')""")
                        )
                    ).scalar()
            return Response(
                status_code=200
                if valid and (public.state.settings.static / "index.html").is_file()
                else 503
            )
        except (TimeoutError, SQLAlchemyError):
            return Response(status_code=503)

    return health


async def main() -> None:
    public = create_app(Settings(database_url(), origin=os.getenv("KHP_PREVIEW_ORIGIN", ORIGIN)))
    proxy = os.environ.get("KHP_TRUSTED_PROXY", "")
    if "*" in proxy:
        raise ValueError("A specific trusted proxy is required")
    app = uvicorn.Server(
        uvicorn.Config(
            public,
            host="0.0.0.0",
            port=8000,
            access_log=False,
            server_header=False,
            proxy_headers=bool(proxy),
            forwarded_allow_ips=proxy,
            ws_max_size=65536,
            ws_max_queue=8,
            limit_concurrency=96,
            timeout_keep_alive=10,
        )
    )
    health = uvicorn.Server(
        uvicorn.Config(
            probes(public), host="127.0.0.1", port=8001, proxy_headers=False, access_log=False
        )
    )

    async def supervise() -> None:
        while not app.should_exit and not health.should_exit:
            await asyncio.sleep(0.5)
        app.should_exit = health.should_exit = True

    await asyncio.gather(app.serve(), health.serve(), supervise())


if __name__ == "__main__":
    asyncio.run(main())
