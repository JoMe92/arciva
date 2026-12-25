"""The graphics card of a helper, for the models that recognise people and things.

A driver can crash the whole program or never answer. So another process tries the card
first and compares it with the processor. Only then this one uses it.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any, NamedTuple

import numpy as np

from backend.app.exiftool import NO_CONSOLE
from backend.app.services import edit_models, model_files, model_sessions
from backend.app.services import recognition_models

logger = logging.getLogger("arciva.helper")

#: Both models are opened twice, on a computer that may be slow.
_TRIAL_SECONDS = 240
_LIBRARY = "webgpu"
_NONE_FOUND = "No graphics card was found that Arciva can use."


class Unusable(RuntimeError):
    """The text is for the person in front of the computer."""


class State(NamedTuple):
    """`word` is untried, used or unusable."""

    word: str = "untried"
    #: The name of the card, or what is wrong with it.
    note: str | None = None


# --- the card itself ---


def _find_card() -> Any:
    import onnxruntime

    try:
        import onnxruntime_ep_webgpu as plugin
    except ImportError as exc:
        raise Unusable("This package of Arciva cannot use graphics cards.") from exc
    name = plugin.get_ep_name()

    def cards() -> list[Any]:
        kind = onnxruntime.OrtHardwareDeviceType.GPU
        found = onnxruntime.get_ep_devices()
        return [one for one in found if one.ep_name == name and one.device.type == kind]

    if not cards():
        onnxruntime.register_execution_provider_library(
            _LIBRARY, plugin.get_library_path()
        )
    if not (found := cards()):
        raise Unusable(_NONE_FOUND)
    return found[0]


def _name_of(card: Any) -> str:
    known = dict(card.device.metadata)
    return str(known.get("Description") or card.device.vendor or "Graphics card")[:80]


def _open(path: Path, card: Any) -> Any:
    import onnxruntime

    options = onnxruntime.SessionOptions()
    options.log_severity_level = 3
    options.add_provider_for_devices([card], {})
    return onnxruntime.InferenceSession(str(path), options)


# --- trying it, in a process of its own ---


def trial_picture(side: int) -> np.ndarray:
    """Edges, colours and gradients. The same each time."""
    y, x = np.mgrid[0:side, 0:side].astype(np.float32) / side
    picture = np.stack([x, y, (np.sin(20 * x) * np.cos(14 * y) + 1) / 2])
    picture[:, side // 4 : side // 2, side // 3 : side // 2] = 0.9
    picture[1:, (x - 0.7) ** 2 + (y - 0.6) ** 2 < 0.02] = 0.1
    return picture[None]


def same_things(expected: dict[str, np.ndarray], found: dict[str, np.ndarray]) -> bool:
    """The order may differ, as many places are about as likely as each other."""
    scores = [1 / (1 + np.exp(-one["logits"][0].max(1))) for one in (expected, found)]
    if np.abs(np.sort(scores[0]) - np.sort(scores[1])).max() > 0.03:
        return False
    best = expected["pred_boxes"][0][np.argsort(-scores[0])[:5]]
    distances = np.abs(best[:, None] - found["pred_boxes"][0][None]).max(2)
    return bool(distances.min(1).max() < 0.02)


def same_look(expected: dict[str, np.ndarray], found: dict[str, np.ndarray]) -> bool:
    a, b = (one["pooler_output"][0] for one in (expected, found))
    return bool(a @ b > 0.999 * np.linalg.norm(a) * np.linalg.norm(b))


#: Values as `recognition_models` prepares them.
_TRIALS = {
    "find_things.onnx": (640, lambda value: value, same_things),
    "compare_things.onnx": (224, lambda value: value * 2 - 1, same_look),
}


def _measured(session: Any, value: np.ndarray) -> tuple[dict[str, np.ndarray], float]:
    names = [output.name for output in session.get_outputs()]
    inputs = {session.get_inputs()[0].name: value}
    # The first time, a card also prepares its programs.
    session.run(None, inputs)
    begin = time.perf_counter()
    results = session.run(None, inputs)
    return dict(zip(names, results)), time.perf_counter() - begin


def compare(name: str, processor: Any, card: Any) -> tuple[float, float]:
    """The seconds of both. Raises ``Unusable`` if their results differ."""
    side, prepare, is_same = _TRIALS[name]
    value = prepare(trial_picture(side))
    expected, slow = _measured(processor, value)
    found, fast = _measured(card, value)
    if not all(np.isfinite(one).all() for one in found.values()):
        raise Unusable("The graphics card calculates wrong numbers.")
    if not is_same(expected, found):
        raise Unusable("The graphics card finds other things than the processor.")
    return slow, fast


def try_card() -> dict[str, Any]:
    """What the other process answers."""
    try:
        card = _find_card()
        slow = fast = 0.0
        for name in _TRIALS:
            path = _model(name)
            seconds = compare(
                name, model_sessions.on_processor(path), _open(path, card)
            )
            slow, fast = slow + seconds[0], fast + seconds[1]
        logger.info("processor %.3f s, graphics card %.3f s", slow, fast)
        if fast >= slow:
            raise Unusable("The graphics card is not faster than the processor.")
        return {"card": _name_of(card)}
    except Unusable as exc:
        return {"problem": str(exc)}
    except Exception as exc:
        logger.exception("the graphics card cannot be used")
        return {"problem": f"The graphics card cannot be used: {exc}"[:300]}


def _model(name: str) -> Path:
    return model_files.fetch(name, recognition_models.FILES[name], edit_models.folder())


# --- using it ---


class Graphics:
    """Tried with the first photo, as the models may have to be loaded first."""

    def __init__(self, command: list[str]) -> None:
        self._command = command
        self._lock = threading.Lock()
        self._card: Any = None
        self.state = State()

    def _ask_other_process(self) -> dict[str, Any]:
        try:
            done = subprocess.run(
                self._command,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                timeout=_TRIAL_SECONDS,
                creationflags=NO_CONSOLE,
                env={**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1"},
            )
            return json.loads(done.stdout.splitlines()[-1])
        except subprocess.TimeoutExpired:
            return {"problem": "The graphics card did not answer."}
        except (OSError, ValueError, IndexError):
            return {"problem": "The driver of the graphics card has crashed."}

    def _try(self) -> None:
        for name in _TRIALS:
            # So that the time for the trial is not spent on loading them.
            _model(name)
        answer = self._ask_other_process()
        if problem := answer.get("problem"):
            raise Unusable(problem)
        self._card = _find_card()
        self.state = State("used", str(answer.get("card")))

    def open(self, path: Path) -> Any:
        """For `model_sessions.card`."""
        if path.name not in _TRIALS or self.state.word == "unusable":
            return None
        with self._lock:
            try:
                if self._card is None:
                    self._try()
                return _open(path, self._card)
            except model_files.ModelUnavailable:
                raise
            except Exception as exc:
                known = str(exc) if isinstance(exc, Unusable) else None
                if known is None:
                    logger.exception("the graphics card cannot be used")
                self._card = None
                self.state = State(
                    "unusable", known or "The graphics card cannot be used."
                )
                logger.warning("without the graphics card: %s", self.state.note)
                return None


def print_trial() -> int:
    """For the other process."""
    logging.basicConfig(level=logging.INFO, stream=sys.stderr)
    # Libraries may print as well, so the answer is the last line.
    print(json.dumps(try_card()), flush=True)
    # Some drivers crash while they are closed. The answer is known by then.
    os._exit(0)
