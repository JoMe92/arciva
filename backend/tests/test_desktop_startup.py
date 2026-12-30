"""Optional imports before the first desktop window and the first chat."""

from __future__ import annotations

import asyncio
import os
import subprocess
import sys
import threading
from pathlib import Path
from types import ModuleType
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pytest
from fastapi import FastAPI

from backend.app import models, photo_owner, schemas
from backend.app.services import agent
from backend.worker import worker


def test_desktop_starts_without_chat_or_tracing(tmp_path: Path) -> None:
    # The other tests may already have used both packages.
    script = """
import sys
from backend.app import main
from backend.worker import local
local.worker._instrument({})
# FastAPI itself requires the OpenTelemetry API, including when tracing is off.
for name in (
    "backend.app.services.agent_tools", "mcp", "mcp_types",
    "opentelemetry.sdk", "opentelemetry.instrumentation", "opentelemetry.exporter",
):
    assert name not in sys.modules, name
"""
    subprocess.run(
        [sys.executable, "-c", script],
        cwd=Path(__file__).resolve().parents[2],
        env={
            **os.environ,
            "APP_ENV": "desktop",
            "DATABASE_URL": "",
            "REDIS_URL": "",
            "APP_DB_PATH": str(tmp_path / "app.db"),
            "APP_MEDIA_ROOT": str(tmp_path / "media"),
            "LOGS_DIR": str(tmp_path / "logs"),
            "OTEL_EXPORTER_OTLP_ENDPOINT": "",
        },
        check=True,
        timeout=120,
    )


@pytest.mark.asyncio
async def test_tracing_is_ready_before_requests_and_jobs(
    app: FastAPI,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend.app import main

    pytest.importorskip("opentelemetry.instrumentation.fastapi")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://localhost:4317")
    with (
        patch("opentelemetry.trace.set_tracer_provider") as provider,
        patch("opentelemetry.trace.get_tracer_provider", return_value=None),
        patch("opentelemetry.trace.get_tracer") as tracer,
        patch("opentelemetry.sdk.trace.export.BatchSpanProcessor"),
        patch("opentelemetry.exporter.otlp.proto.grpc.trace_exporter.OTLPSpanExporter"),
        patch("opentelemetry.instrumentation.logging.LoggingInstrumentor"),
        patch("opentelemetry.instrumentation.sqlalchemy.SQLAlchemyInstrumentor"),
        patch("opentelemetry.instrumentation.fastapi.FastAPIInstrumentor") as api,
    ):
        main._instrument(app)
        api.instrument_app.assert_called_once_with(
            app,
            tracer_provider=provider.call_args.args[0],
            server_request_hook=main.hide_tokens,
        )
        ctx = {}
        worker._instrument(ctx)
        assert provider.call_count == 2

        @worker.trace_job
        async def sample(ctx: dict, photo: str) -> str:
            return photo

        assert await sample(ctx, "1") == "1"
        tracer.return_value.start_as_current_span.assert_called_once_with(
            "sample", attributes={"asset.id": "1"}
        )


@pytest.mark.asyncio
async def test_stopping_first_chat_does_not_stop_another_accounts_import(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    loop = asyncio.get_running_loop()
    started = asyncio.Event()
    release = threading.Event()
    adapter = ModuleType("test_tools")
    adapter.build_server = MagicMock(side_effect=RuntimeError("built"))
    imports = []

    def load() -> ModuleType:
        imports.append((threading.get_ident(), photo_owner.current()))
        loop.call_soon_threadsafe(started.set)
        assert release.wait(30)
        return adapter

    monkeypatch.setattr(agent, "_adapter", None)
    monkeypatch.setattr(agent, "_import_tools", load)
    request = schemas.AgentRequest(text="Hello")
    first = agent.Turn(models.AgentTurn(id=uuid4(), user_id=uuid4()), request)
    other = agent.Turn(models.AgentTurn(id=uuid4(), user_id=uuid4()), request)
    monkeypatch.setattr(agent, "_running", {first.id: first})
    monkeypatch.setattr(first, "save", AsyncMock())
    client = MagicMock()

    async def open_other() -> None:
        async with agent.serve_tools(client, other):
            pytest.fail("The test server never starts")

    with photo_owner.photos_of(first.user_id):
        first.task = asyncio.create_task(agent._work(first, request, [], None, None))
    try:
        await asyncio.wait_for(started.wait(), 30)
        with photo_owner.photos_of(other.user_id):
            second = asyncio.create_task(open_other())
        first.stop()
        await asyncio.wait_for(first.task, 10)
        assert first.answer.state == "stopped" and not agent._running
    finally:
        release.set()
    with pytest.raises(RuntimeError, match="built"):
        await second
    assert await agent._tool_adapter() is adapter
    assert len(imports) == 1
    assert imports[0][0] != threading.get_ident() and imports[0][1] is None
    adapter.build_server.assert_called_once_with(client, other)


@pytest.mark.asyncio
async def test_chat_can_retry_a_failed_import(monkeypatch: pytest.MonkeyPatch) -> None:
    adapter = ModuleType("test_tools")
    load = MagicMock(side_effect=[ImportError(), adapter])
    monkeypatch.setattr(agent, "_adapter", None)
    monkeypatch.setattr(agent, "_import_tools", load)
    with pytest.raises(ImportError):
        await agent._tool_adapter()
    assert await agent._tool_adapter() is adapter
    assert load.call_count == 2


@pytest.mark.asyncio
async def test_stop_before_the_first_step_releases_the_account(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    request = schemas.AgentRequest(text="Hello")
    turn = agent.Turn(models.AgentTurn(id=uuid4(), user_id=uuid4()), request)
    monkeypatch.setattr(agent, "_running", {turn.id: turn})
    monkeypatch.setattr(turn, "save", AsyncMock())
    adapter = AsyncMock()
    monkeypatch.setattr(agent, "_tool_adapter", adapter)
    turn.task = asyncio.create_task(agent._work(turn, request, [], None, None))
    turn.stop()
    await turn.task
    assert turn.answer.state == "stopped" and not agent._running
    adapter.assert_not_awaited()
