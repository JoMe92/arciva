"""Nobody can write an entry of their own into the log."""

import logging
import sys

import pytest

from backend.app import logging_utils
from backend.app.logging_utils import OneLineFormatter

FORMAT = "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
FORGED = "2026-01-01 00:00:00 | INFO | arciva.api | forged"


@pytest.fixture
def log(tmp_path, monkeypatch):
    """The log file of the server, without changing the logging of the tests."""
    root = logging.getLogger()
    before, level = list(root.handlers), root.level
    monkeypatch.setattr(logging_utils, "_configured", False)
    servers = [logging.getLogger(name) for name in ("uvicorn", "uvicorn.error")]
    of_servers = [list(server.handlers) for server in servers]
    # The client of the tests notes its requests, too.
    monkeypatch.setattr(logging.getLogger("httpx"), "disabled", True)
    logging_utils.setup_logging(str(tmp_path))
    yield lambda: (tmp_path / "backend.log").read_text("utf-8").splitlines()
    for handler in set(root.handlers) - set(before):
        root.removeHandler(handler)
        handler.close()
    root.setLevel(level)
    for server, handlers in zip(servers, of_servers):
        server.handlers = handlers


@pytest.mark.asyncio
async def test_line_break_in_an_address(client, log):
    await client.get(f"/x%0A{FORGED}%0D%1B[31m%E2%80%A8")
    entries = [line for line in log() if "forged" in line]
    assert len(entries) == 1
    assert not entries[0].startswith("2026-01-01")
    assert r"/x\n2026-01-01" in entries[0]
    assert r"\r\x1b[31m\u2028 -> " in entries[0]


def _formatted(message: str, *values, error=None) -> str:
    record = logging.LogRecord(
        "arciva", logging.ERROR, __file__, 1, message, values, error
    )
    return OneLineFormatter(FORMAT).format(record)


def test_names_from_outside():
    assert len(_formatted("not read: %s", f"a.jpg\n{FORGED}").splitlines()) == 1
    # Ordinary names stay as they are.
    assert _formatted("not read: %s", "Ümläut 写真.jpg").endswith("Ümläut 写真.jpg")


def test_errors_keep_their_lines():
    try:
        raise ValueError(f"unknown name\n{FORGED}")
    except ValueError:
        lines = _formatted("failed", error=sys.exc_info()).split("\n")
    assert "Traceback" in lines[1]
    assert all(line.startswith("  ") for line in lines[1:])
