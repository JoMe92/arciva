import asyncio
import logging
import mimetypes
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from fastapi import Depends, FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException
from starlette.middleware.gzip import GZipMiddleware
from starlette.responses import FileResponse, JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send
import arciva_imaging
from backend.share import rules
from backend.share.app import router as visitors_router
from . import db, models, schemas
from .deps import address_for_log, get_settings
from .features import FEATURES
from .middleware import (
    MAX_JSON_BYTES,
    ClientAddressMiddleware,
    KnownHostMiddleware,
    SameOriginMiddleware,
    SecurityHeadersMiddleware,
    SignedInMiddleware,
    TakenOverMiddleware,
    without_token,
)
from .routers import (
    project_backups,
    projects,
    uploads,
    assets,
    backups,
    settings,
    hub,
    edit_versions,
    photo_merges,
    photo_stacks,
    smart_albums,
    looks,
    layer_presets,
    color_profiles,
    creations,
    database_place,
    sounds,
    device_changes,
    moves,
    trash,
    edit_tools,
    export_jobs,
    galleries,
    gallery_host,
    helper_work,
    helpers,
    home_storage,
    helping,
    auth,
    ai,
    agent,
    network,
    processing,
    storage_space,
    storage_work,
    things,
    window_folders,
)
from .logging_utils import setup_logging
from .originals import OriginalLost, OriginalsUnavailable
from .resources import RENDERED_AT_ONCE
from .services import (
    annotations,
    attempts,
    codex_login,
    home_orders,
    identity,
    jobs,
    photo_source,
    setup_code,
)
from .services import export_jobs as export_jobs_service
from .services import gallery_host as gallery_host_service
from .services.gallery_visits import HomePlace
from .schema_utils import ensure_base_schema
from .security import get_current_user
from .version import VERSION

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
        if path.startswith("assets/") and response.status_code == 200:
            # Vite puts a content hash into these file names.
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-cache"
        return response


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
    """Compress everything except photos, archives and packed numbers."""

    def __init__(
        self,
        app: ASGIApp,
        minimum_size: int,
        compresslevel: int,
        *,
        desktop: bool = False,
    ) -> None:
        super().__init__(app, minimum_size=minimum_size, compresslevel=compresslevel)
        # Large lists cost more CPU to compress than the extra bytes cost on
        # loopback. Keep the smaller answer for phones using this same server.
        self.local = (
            GZipMiddleware(app, minimum_size=minimum_size, compresslevel=1)
            if desktop
            else None
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        client = scope.get("client")
        if path.endswith(
            ("/preview", "/download", "/thumbs/256", "/thumb", ".zip", "/compact")
        ) or ("/derivatives/" in path):
            await self.app(scope, receive, send)
        elif (
            self.local
            and client
            and client[0] in ("127.0.0.1", "::1")
            and path.startswith("/v1/projects/")
            and path.endswith("/assets")
        ):
            await self.local(scope, receive, send)
        else:
            await super().__call__(scope, receive, send)


def hide_tokens(span: Any, scope: Scope) -> None:
    """Traces must not contain the secret addresses of galleries either."""
    path = scope.get("path", "")
    hidden = without_token(path)
    if span is None or not span.is_recording() or hidden == path:
        return
    for name, value in dict(getattr(span, "attributes", None) or {}).items():
        if isinstance(value, str) and path in value:
            span.set_attribute(name, value.replace(path, hidden))
    span.update_name(f"{scope.get('method', '')} {hidden}".strip())


def _instrument(app: FastAPI) -> None:
    if not os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT"):
        return
    try:
        from opentelemetry import trace
        from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import (
            OTLPSpanExporter,
        )
        from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
        from opentelemetry.instrumentation.logging import LoggingInstrumentor
        from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor
    except ModuleNotFoundError:
        startup_logger.warning("OpenTelemetry is unavailable, tracing is disabled")
        return

    resource = Resource.create(attributes={"service.name": "arciva-backend"})
    provider = TracerProvider(resource=resource)
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
    LoggingInstrumentor().instrument(set_logging_format=True)
    SQLAlchemyInstrumentor().instrument()
    FastAPIInstrumentor.instrument_app(
        app, tracer_provider=provider, server_request_hook=hide_tokens
    )


def create_app() -> FastAPI:
    s = get_settings()
    setup_logging(s.logs_dir)
    startup_logger.info("Starting Arciva backend (env=%s)", s.app_env)
    db_label = address_for_log(s.database_url) if s.database_url else s.app_db_path
    startup_logger.info("Using database: %s", db_label)
    startup_logger.info("Using media root: %s", s.fs_root)
    startup_logger.info(
        "CORS allow_origins: %s", ", ".join(s.allowed_origins) or "<none>"
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        arciva_imaging.limit_pixels(s.max_megapixels * 1_000_000)
        startup_logger.info("Ensuring base schema on %s", db_label)
        await ensure_base_schema()
        startup_logger.info("Base schema ready on %s", db_label)
        await photo_source.doubt_at_start()
        async with db.SessionLocal() as session:
            await setup_code.announce(session)
        exports = asyncio.create_task(export_jobs_service.continue_unfinished())
        home = asyncio.create_task(home_orders.look_after_forever())
        host = asyncio.create_task(gallery_host_service.look_after_forever())
        if s.redis_url:
            yield
            await codex_login.close()
            exports.cancel()
            home.cancel()
            host.cancel()
            await annotations.finish_writing()
            await jobs.close()
            return
        from backend.worker.local import LocalJobs

        local_jobs = LocalJobs(s.worker_concurrency or RENDERED_AT_ONCE)
        jobs.use_local_queue(local_jobs)
        await local_jobs.start()
        try:
            yield
        finally:
            await codex_login.close()
            exports.cancel()
            home.cancel()
            host.cancel()
            jobs.use_local_queue(None)
            await local_jobs.stop()

    # Only developers need the description of the API.
    with_docs = s.app_env.lower() in ("dev", "test")
    app = FastAPI(
        title="Arciva API",
        version=VERSION,
        lifespan=lifespan,
        max_body_size=MAX_JSON_BYTES,
        docs_url="/docs" if with_docs else None,
        redoc_url="/redoc" if with_docs else None,
        openapi_url="/openapi.json" if with_docs else None,
    )
    _instrument(app)

    app.add_middleware(TakenOverMiddleware)
    app.add_middleware(SignedInMiddleware)
    app.add_middleware(
        TextGZipMiddleware,
        minimum_size=1024,
        compresslevel=5,
        desktop=s.app_env == "desktop",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=s.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # The last one is the first that sees a request.
    app.add_middleware(SameOriginMiddleware, settings=s)
    app.add_middleware(KnownHostMiddleware, settings=s)
    app.add_middleware(RequestLogMiddleware)
    app.add_middleware(SecurityHeadersMiddleware, settings=s)
    if s.client_address_header.strip():
        app.add_middleware(ClientAddressMiddleware, header=s.client_address_header)

    @app.exception_handler(OriginalsUnavailable)
    async def originals_unavailable(_request, exc: OriginalsUnavailable):
        return JSONResponse({"detail": str(exc)}, status_code=503)

    @app.exception_handler(OriginalLost)
    async def original_lost(_request, exc: OriginalLost):
        return JSONResponse({"detail": str(exc)}, status_code=404)

    app.include_router(auth.router)
    app.include_router(project_backups.router)
    app.include_router(projects.router)
    app.include_router(uploads.router)
    app.include_router(assets.router)
    app.include_router(edit_tools.router)
    app.include_router(settings.router)
    app.include_router(hub.router)
    app.include_router(looks.router)
    app.include_router(layer_presets.router)
    app.include_router(color_profiles.router)
    app.include_router(color_profiles.photos_router)
    app.include_router(color_profiles.tables_router)
    app.include_router(creations.router)
    app.include_router(sounds.router)
    app.include_router(device_changes.router)
    app.include_router(edit_versions.router)
    app.include_router(smart_albums.router)
    app.include_router(photo_merges.router)
    app.include_router(photo_stacks.router)
    app.include_router(moves.router)
    app.include_router(trash.router)
    app.include_router(gallery_host.router)
    app.include_router(galleries.router)
    app.include_router(galleries.public_router)
    # The same pages and answers for visitors as on the gallery host.
    app.state.store = HomePlace()
    app.state.limits = attempts.visitors
    app.include_router(visitors_router, max_body_size=rules.MAX_BODY_BYTES)
    app.include_router(export_jobs.router)
    app.include_router(ai.router)
    app.include_router(agent.router)
    app.include_router(network.router)
    app.include_router(database_place.router)
    app.include_router(window_folders.router)
    app.include_router(helpers.router)
    app.include_router(backups.router)
    app.include_router(helper_work.router)
    app.include_router(home_storage.router)
    app.include_router(storage_work.router)
    app.include_router(helping.router)
    app.include_router(processing.router)
    app.include_router(storage_space.router)
    app.include_router(things.router)

    @app.get("/v1/features", response_model=schemas.ServerFeatures)
    async def features(_user: models.User = Depends(get_current_user)):
        return schemas.ServerFeatures(features=list(FEATURES))

    @app.get("/health")
    async def health(
        nonce: str | None = Query(
            default=None,
            pattern=identity.NONCE,
            description="A random number to sign, so that the answer shows which "
            "server this is.",
        )
    ) -> dict[str, bool | str]:
        answer: dict[str, bool | str] = {"ok": True}
        # Lets a second start of the desktop application find the first one.
        if s.app_env == "desktop":
            answer["app"] = "arciva-desktop"
        if nonce is not None:
            answer["identity"] = identity.public_key(s.secret_key)
            answer["proof"] = identity.prove(s.secret_key, nonce)
        return answer

    frontend_dist = Path(os.environ.get("FRONTEND_DIST_DIR", "/app/frontend_dist"))
    if frontend_dist.exists():
        startup_logger.info("Serving frontend from %s", frontend_dist)

        @app.api_route(
            "/g/{token:path}", methods=["GET", "HEAD"], include_in_schema=False
        )
        async def gallery_page(token: str) -> FileResponse:
            """The same for every link. Messengers that look at it learn nothing."""
            return FileResponse(frontend_dist / "gallery.html", media_type="text/html")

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
