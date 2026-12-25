from __future__ import annotations

import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Optional

_configured = False


def _visible(text: str) -> str:
    """Control characters as they are written in Python, for example ``\\n``."""
    if text.isprintable():
        return text
    return "".join(
        char if char.isprintable() else char.encode("unicode_escape").decode()
        for char in text
    )


class OneLineFormatter(logging.Formatter):
    """Starts a line only for an entry.

    Addresses and names come from outside. With a line break, they could pretend to be
    an entry of their own. The lines of an error are indented instead.
    """

    def formatMessage(self, record: logging.LogRecord) -> str:
        record.message = _visible(record.message)
        return super().formatMessage(record)

    def formatException(self, ei) -> str:
        lines = super().formatException(ei).split("\n")
        return "\n".join(f"  {_visible(line)}" for line in lines)


def setup_logging(
    log_dir: str,
    level: int = logging.INFO,
    module_log_level: Optional[int] = None,
) -> None:
    """
    Configure root logger with a rotating file handler that writes to the
    provided directory. Subsequent calls are no-ops to avoid duplicating
    handlers when the application reloads.
    """
    global _configured
    if _configured:
        return

    path = Path(log_dir)
    path.mkdir(parents=True, exist_ok=True)
    log_file = path / "backend.log"

    formatter = OneLineFormatter(
        "%(asctime)s | %(levelname)s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    file_handler = RotatingFileHandler(
        log_file,
        maxBytes=5_000_000,
        backupCount=5,
        encoding="utf-8",
        errors="backslashreplace",
    )
    file_handler.setFormatter(formatter)
    file_handler.setLevel(level)

    console_handler = logging.StreamHandler()
    console_handler.setFormatter(formatter)
    console_handler.setLevel(level)

    root_logger = logging.getLogger()
    root_logger.setLevel(min(level, root_logger.level or level))

    # Avoid attaching duplicate handlers if uvicorn reloads the process.
    if not any(
        isinstance(h, RotatingFileHandler)
        and getattr(h, "baseFilename", None) == str(log_file)
        for h in root_logger.handlers
    ):
        root_logger.addHandler(file_handler)

    if not any(isinstance(h, logging.StreamHandler) for h in root_logger.handlers):
        root_logger.addHandler(console_handler)

    # Optionally raise level for our application namespace without touching
    # other loggers such as SQLAlchemy which can be noisy.
    if module_log_level is not None:
        logging.getLogger("arciva").setLevel(module_log_level)

    # The application logs its requests itself, with their duration.
    logging.getLogger("uvicorn.access").disabled = True
    for name in ("uvicorn", "uvicorn.error"):
        logging.getLogger(name).addHandler(file_handler)
        logging.getLogger(name).addHandler(console_handler)

    _configured = True
