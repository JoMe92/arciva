import logging
import mimetypes
import os
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send
from .deps import get_settings
from .routers import (
    project_backups,
    projects,
    uploads,
    assets,
    settings,
    hub,
    edit_versions,
    photo_merges,
    photo_stacks,
    smart_albums,
    looks,
    creations,
    device_changes,
    moves,
    trash,
    edit_tools,
    export_jobs,
    galleries,
    auth,
    ai,
    agent,
    network,
    processing,
    storage_space,
    things,
)
from .routers.galleries import PRIVATE_PAGE
from .logging_utils import setup_logging
from .originals import OriginalsUnavailable
from .services import annotations, jobs
from .schema_utils import ensure_base_schema

try:  # Optional OpenTelemetry integration
    from opentelemetry import trace
    from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
    from opentelemetry.instrumentation.logging import LoggingInstrumentor
    from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
    from opentelemetry.sdk.resources import Resource
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor

    _OTEL_AVAILABLE = True
except ModuleNotFoundError:  # pragma: no cover - optional dependency
    trace = None  # type: ignore[assignment]
    OTLPSpanExporter = None  # type: ignore[assignment]
    FastAPIInstrumentor = None  # type: ignore[assignment]
    LoggingInstrumentor = None  # type: ignore[assignment]
    SQLAlchemyInstrumentor = None  # type: ignore[assignment]
    Resource = None  # type: ignore[assignment]
    TracerProvider = None  # type: ignore[assignment]
    BatchSpanProcessor = None  # type: ignore[assignment]
    _OTEL_AVAILABLE = False

api_logger = logging.getLogger("arciva.api")
startup_logger = logging.getLogger("arciva.startup")

# Windows takes these from its registry, where other programs change them. Browsers run
# no script that is sent as text.
for _type, _suffix in (
    ("text/javascript", ".js"),
    ("text/css", ".css"),
    ("application/wasm", ".wasm"),
    ("image/svg+xml", ".svg"),
    ("application/manifest+json", ".webmanifest"),
    ("application/zip", ".zip"),
):
    mimetypes.add_type(_type, _suffix)


class SPAStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):  # type: ignore[override]
        file = path
        # Starlette uses the separator of the system.
        path = path.replace(os.sep, "/")
        try:
            response = await super().get_response(file, scope)
        except HTTPException as exc:
            accept = Headers(scope=scope).get("accept", "")
            is_page = "text/html" in accept and not path.startswith("v1/")
            if exc.status_code != 404 or not is_page:
                raise
            response = await super().get_response("index.html", scope)
        if path.startswith("g/"):
            # The address of a shared gallery is a secret.
            response.headers.update(PRIVATE_PAGE)
        if path.startswith("assets/") and response.status_code == 200:
            # Vite puts a content hash into these file names.
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-cache"
        return response


def without_token(path: str) -> str:
    """The path for the log. Whoever knows the token of a gallery can open it."""
    return re.sub(r"^/(g|v1/shared)/[^/]+", r"/\1/…", path)


class RequestLogMiddleware:
    """Logs every request once and answers unexpected errors.

    Plain ASGI, because the middleware of Starlette that wraps responses takes longer
    than sending a thumbnail.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        start = time.perf_counter()
        status: int | None = None

        async def send_and_note(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        request = f"{scope['method']} {without_token(scope['path'])}"
        try:
            await self.app(scope, receive, send_and_note)
        except Exception:
            duration_ms = (time.perf_counter() - start) * 1000
            api_logger.exception(
                "Unhandled error in %s (%.2f ms)", request, duration_ms
            )
            if status is not None:
                raise
            response = JSONResponse(
                {"detail": "Internal server error. See logs."}, status_code=500
            )
            await response(scope, receive, send)
            return
        duration_ms = (time.perf_counter() - start) * 1000
        api_logger.info("%s -> %s (%.2f ms)", request, status, duration_ms)


class TextGZipMiddleware(GZipMiddleware):
    """Compress everything except photos and archives."""

    async def __call__(self, scope, receive, send):
        path = scope.get("path", "")
        if path.endswith(
            ("/preview", "/download", "/thumbs/256", "/thumb", ".zip")
        ) or ("/derivatives/" in path):
            await self.app(scope, receive, send)
        else:
            await super().__call__(scope, receive, send)


def create_app() -> FastAPI:
    s = get_settings()
    setup_logging(s.logs_dir)
    startup_logger.info("Starting Arciva backend (env=%s)", s.app_env)
    startup_logger.info("Using database: %s", s.database_url or s.app_db_path)
    startup_logger.info("Using media root: %s", s.fs_root)
    startup_logger.info(
        "CORS allow_origins: %s", ", ".join(s.allowed_origins) or "<none>"
    )

    tracer_provider = None
    if _OTEL_AVAILABLE and os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT"):
        resource = Resource.create(attributes={"service.name": "arciva-backend"})
        tracer_provider = TracerProvider(resource=resource)
        otlp_exporter = OTLPSpanExporter()  # Defaults to localhost:4317 or env var
        span_processor = BatchSpanProcessor(otlp_exporter)
        tracer_provider.add_span_processor(span_processor)
        trace.set_tracer_provider(tracer_provider)

        LoggingInstrumentor().instrument(set_logging_format=True)
        SQLAlchemyInstrumentor().instrument()
    else:  # pragma: no cover - exercised implicitly during tests
        startup_logger.info("OTEL_EXPORTER_OTLP_ENDPOINT not set; tracing is disabled")

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        db_label = s.database_url or s.app_db_path
        startup_logger.info("Ensuring base schema on %s", db_label)
        await ensure_base_schema()
        startup_logger.info("Base schema ready on %s", db_label)
        if s.redis_url:
            yield
            await annotations.finish_writing()
            return
        from backend.worker.local import LocalJobs

        local_jobs = LocalJobs(s.worker_concurrency)
        jobs.use_local_queue(local_jobs)
        await local_jobs.start()
        try:
            yield
        finally:
            jobs.use_local_queue(None)
            await local_jobs.stop()

    app = FastAPI(title="Arciva API", version="0.49.0", lifespan=lifespan)
    if _OTEL_AVAILABLE and tracer_provider:
        FastAPIInstrumentor.instrument_app(app, tracer_provider=tracer_provider)

    app.add_middleware(TextGZipMiddleware, minimum_size=1024, compresslevel=5)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.add_middleware(RequestLogMiddleware)

    @app.exception_handler(OriginalsUnavailable)
    async def originals_unavailable(_request, exc: OriginalsUnavailable):
        return JSONResponse({"detail": str(exc)}, status_code=503)

    app.include_router(auth.router)
    app.include_router(project_backups.router)
    app.include_router(projects.router)
    app.include_router(uploads.router)
    app.include_router(assets.router)
    app.include_router(edit_tools.router)
    app.include_router(settings.router)
    app.include_router(hub.router)
    app.include_router(looks.router)
    app.include_router(creations.router)
    app.include_router(device_changes.router)
    app.include_router(edit_versions.router)
    app.include_router(smart_albums.router)
    app.include_router(photo_merges.router)
    app.include_router(photo_stacks.router)
    app.include_router(moves.router)
    app.include_router(trash.router)
    app.include_router(galleries.router)
    app.include_router(galleries.public_router)
    app.include_router(export_jobs.router)
    app.include_router(ai.router)
    app.include_router(agent.router)
    app.include_router(network.router)
    app.include_router(processing.router)
    app.include_router(storage_space.router)
    app.include_router(things.router)

    @app.get("/health")
    async def health():
        # Lets a second start of the desktop application find the first one.
        if s.app_env == "desktop":
            return {"ok": True, "app": "arciva-desktop"}
        return {"ok": True}

    frontend_dist = Path(os.environ.get("FRONTEND_DIST_DIR", "/app/frontend_dist"))
    if frontend_dist.exists():
        startup_logger.info("Serving frontend from %s", frontend_dist)
        app.mount(
            "/",
            SPAStaticFiles(directory=frontend_dist, html=True),
            name="frontend",
        )
    else:
        startup_logger.info(
            "FRONTEND_DIST_DIR not found (%s); skipping static frontend mount",
            frontend_dist,
        )

    return app


app = create_app()
