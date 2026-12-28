"""The one place that opens the models, and decides what they run on.

That is the graphics card where `card` is set, by the worker of a server or by a helper,
see `backend/helper/graphics.py`. Everything else, and every computer without a card that
passed its trial, uses the processor.
"""

from __future__ import annotations

import asyncio
import logging
import os
from collections.abc import Callable
from concurrent.futures import Executor
from pathlib import Path
from typing import Any, TypeVar

import numpy as np

logger = logging.getLogger("arciva.models")

T = TypeVar("T")

#: Opens a model on the graphics card, or returns None if it cannot be used.
card: Callable[[Path], Any] | None = None


class CardFailed(RuntimeError):
    pass


class Stopped(Exception):
    """Nobody waits for the result any more."""


class Stop:
    """Ends what a model calculates, from another thread."""

    def __init__(self) -> None:
        self._asked = False
        self._options: Any = None

    def now(self) -> None:
        # In this order: whoever sets the options looks at the answer afterwards.
        self._asked = True
        if self._options is not None:
            self._options.terminate = True

    def check(self) -> None:
        if self._asked:
            raise Stopped

    def run(
        self, session: Any, names: list[str] | None, inputs: dict[str, np.ndarray]
    ) -> list:
        import onnxruntime

        self._options = onnxruntime.RunOptions()
        self.check()
        try:
            return session.run(names, inputs, self._options)
        except Exception:
            # The model ends with an error of its own.
            self.check()
            raise


async def run_until_left(worker: Executor, job: Callable[..., T], *args: Any) -> T:
    """Runs ``job(stop, *args)`` in a thread until the caller is cancelled."""
    stop = Stop()
    try:
        return await asyncio.get_running_loop().run_in_executor(
            worker, job, stop, *args
        )
    except asyncio.CancelledError:
        stop.now()
        raise


def on_processor(
    path: Path, *, keep_memory: bool = False, threads: int | None = None
) -> Any:
    # Takes a while to load, and most processes never need it.
    import onnxruntime

    options = onnxruntime.SessionOptions()
    # Leaves room for requests and imports.
    options.intra_op_num_threads = threads or max(1, (os.cpu_count() or 2) // 2)
    # Without it, the memory is given back. Loading again takes less than a second.
    options.enable_cpu_mem_arena = keep_memory
    options.log_severity_level = 3
    if threads:
        # Threads that wait would keep almost all cores busy, although others need them.
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    return onnxruntime.InferenceSession(
        str(path), options, providers=["CPUExecutionProvider"]
    )


class _OnCard:
    """Goes on with the processor when the card fails, so that no photo does."""

    def __init__(self, path: Path, session: Any) -> None:
        self._path = path
        self._session = session
        self._is_on_card = True

    def get_inputs(self) -> Any:
        return self._session.get_inputs()

    def get_outputs(self) -> Any:
        return self._session.get_outputs()

    def run(self, names: list[str] | None, inputs: dict[str, np.ndarray]) -> list:
        if self._is_on_card:
            try:
                results = self._session.run(names, inputs)
                if all(np.isfinite(one).all() for one in results):
                    return results
                raise CardFailed("it calculates wrong numbers")
            except Exception:
                logger.exception("%s goes on without the card", self._path.name)
                self._is_on_card = False
                self._session = on_processor(self._path)
        return self._session.run(names, inputs)


def open_for_photos(path: Path) -> Any:
    """For models that look at many photos, where a graphics card is worth it."""
    session = card(path) if card else None
    return on_processor(path) if session is None else _OnCard(path, session)
