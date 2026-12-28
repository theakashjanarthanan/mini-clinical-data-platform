import json
import sqlite3
from contextlib import closing
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .checks import checks
from .privacy import unsafe_json, valid_count
from .query import CATALOG, CHALLENGE, DRUGS, LABS, Query, release


def create_app(store, operator=False, *, demo=False, public_host=None):
    app = FastAPI(
        redirect_slashes=False, docs_url=None, redoc_url=None, openapi_url=None
    )
    hosts = ["127.0.0.1", "localhost", "testserver"]
    if public_host:
        hosts.append(public_host)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)

    def connect():
        return closing(sqlite3.connect(store.resolve().as_uri() + "?mode=ro", uri=True))

    @app.middleware("http")
    async def local(request: Request, call_next):
        if request.headers.get("origin") not in (
            None,
            f"https://{public_host}"
            if public_host
            else str(request.base_url).rstrip("/"),
        ):
            return JSONResponse({"error": "origin_denied"}, 403)
        try:
            response = await call_next(request)
            if request.url.path.startswith("/api/") and response.headers.get(
                "content-type", ""
            ).startswith("application/json"):
                payload = json.loads(
                    b"".join([part async for part in response.body_iterator])
                )
                if unsafe_json(payload) or (
                    request.url.path == "/api/count"
                    and response.status_code == 200
                    and not valid_count(payload)
                ):
                    raise ValueError("invalid_output")
                response = JSONResponse(payload, status_code=response.status_code)
        except Exception:  # noqa: BLE001 - never echo untrusted values
            # Do not let an exception containing raw input reach a client or a server log.
            response = JSONResponse({"error": "unavailable"}, 503)
        response.headers.update(
            {
                "Cache-Control": "no-store",
                "X-Frame-Options": "DENY",
                "Referrer-Policy": "no-referrer",
                "X-Content-Type-Options": "nosniff",
            }
        )
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid(request, exc):
        return JSONResponse({"error": "invalid_filters"}, 422)

    @app.get("/healthz")
    def health():
        with connect() as db:
            db.execute("SELECT 1 FROM summary").fetchone()
        return {"status": "ok"}

    @app.get("/api/config")
    def config():
        with connect() as db:
            summary = json.loads(db.execute("SELECT data FROM summary").fetchone()[0])
        return {
            "diagnoses": CATALOG["diagnoses"],
            "labs": LABS,
            "drugs": DRUGS,
            "preset": CHALLENGE,
            "operator": operator,
            **({"demo": True} if demo else {}),
            "shifted": summary["shifted"],
        }

    @app.post("/api/count")
    def count(query: Query):
        with connect() as db:
            return release(db, query)

    if operator:

        @app.get("/api/privacy")
        def privacy():
            with connect() as db:
                return json.loads(
                    db.execute("SELECT data FROM summary").fetchone()[0]
                ).get("privacy")

        @app.get("/api/quality")
        def quality():
            with connect() as db:
                return json.loads(db.execute("SELECT data FROM summary").fetchone()[0])[
                    "tables"
                ]

        @app.post("/api/checks")
        def validate():
            return checks()

    dist = Path(__file__).resolve().parent.parent / "web" / "dist"
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True))
    return app
