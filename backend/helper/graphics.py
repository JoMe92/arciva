"""The graphics card, for the models that recognise people and things.

A server and its helpers use it in the same way, whenever there is one.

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

from backend.app.deps import get_settings
from backend.app.exiftool import NO_CONSOLE
from backend.app.services import edit_models, model_files, model_sessions
from backend.app.services import recognition_models

logger = logging.getLogger("arciva.helper")

#: All models are opened twice, on a computer that may be slow.
_TRIAL_SECONDS = 240
_LIBRARY = "webgpu"
#: After as many ends of the program while the card was calculating, it is not used again.
_MAX_CRASHES = 3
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


def same_faces(expected: dict[str, np.ndarray], found: dict[str, np.ndarray]) -> bool:
    return all(
        np.abs(value - found[name]).max() <= 0.02 * max(1.0, float(np.abs(value).max()))
        for name, value in expected.items()
    )


def same_face(expected: dict[str, np.ndarray], found: dict[str, np.ndarray]) -> bool:
    a, b = (next(iter(one.values()))[0] for one in (expected, found))
    return bool(a @ b > 0.999 * np.linalg.norm(a) * np.linalg.norm(b))


#: Values as `recognition_models` prepares them.
_TRIALS = {
    "find_things.onnx": (640, lambda value: value, same_things),
    "compare_things.onnx": (224, lambda value: value * 2 - 1, same_look),
    "find_faces.onnx": (640, lambda value: value * 255, same_faces),
    "compare_faces.onnx": (112, lambda value: value * 255, same_face),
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
        faster = []
        for name in _TRIALS:
            path = _model(name)
            seconds = compare(
                name, model_sessions.on_processor(path), _open(path, card)
            )
            logger.info("%s: processor %.3f s, graphics card %.3f s", name, *seconds)
            # Small models can take longer on a card, as the pictures have to get there.
            if seconds[1] < seconds[0]:
                faster.append(name)
        if not faster:
            raise Unusable("The graphics card is not faster than the processor.")
        return {"card": _name_of(card), "models": faster}
    except Unusable as exc:
        return {"problem": str(exc)}
    except Exception as exc:
        logger.exception("the graphics card cannot be used")
        return {"problem": f"The graphics card cannot be used: {exc}"[:300]}


def _model(name: str) -> Path:
    return model_files.fetch(name, recognition_models.FILES[name], edit_models.folder())


# --- using it ---


class _Guarded:
    """Leaves a mark while the card calculates, which stays if the program crashes."""

    def __init__(self, session: Any, mark: Path) -> None:
        self._session = session
        self._mark = mark
        self.get_inputs = session.get_inputs
        self.get_outputs = session.get_outputs

    def run(self, names: list[str] | None, inputs: dict[str, np.ndarray]) -> list:
        crashes = _crashes(self._mark)
        self._mark.write_text(str(crashes + 1))
        try:
            return self._session.run(names, inputs)
        finally:
            # Also after an error, as the program goes on with the processor then.
            self._mark.unlink(missing_ok=True)


def _crashes(mark: Path) -> int:
    try:
        return int(mark.read_text())
    except (OSError, ValueError):
        return 0


class Graphics:
    """Tried with the first photo, as the models may have to be loaded first.

    `mark` is a file that remembers crashes of the driver between two starts.
    """

    def __init__(self, command: list[str], mark: Path | None = None) -> None:
        self._command = command
        self._mark = mark
        self._models: list[str] = list(_TRIALS)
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
                env={
                    **os.environ,
                    "PYINSTALLER_RESET_ENVIRONMENT": "1",
                    "EDIT_MODELS_DIR": str(edit_models.folder().absolute()),
                },
            )
            return json.loads(done.stdout.splitlines()[-1])
        except subprocess.TimeoutExpired:
            return {"problem": "The graphics card did not answer."}
        except (OSError, ValueError, IndexError):
            return {"problem": "The driver of the graphics card has crashed."}

    def _try(self) -> None:
        if self._mark and _crashes(self._mark) >= _MAX_CRASHES:
            raise Unusable("The driver of the graphics card has crashed.")
        for name in _TRIALS:
            # So that the time for the trial is not spent on loading them.
            _model(name)
        answer = self._ask_other_process()
        if problem := answer.get("problem"):
            raise Unusable(problem)
        self._models = answer.get("models", self._models)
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
                if path.name not in self._models:
                    return None
                session = _open(path, self._card)
                return _Guarded(session, self._mark) if self._mark else session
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


def own_command() -> list[str]:
    """What starts the other process for a server, which has no folder of a helper."""
    if getattr(sys, "frozen", False):
        folder = Path(get_settings().app_media_root).absolute().parent
        return [sys.executable, "helper", "--try-graphics", "--data-dir", str(folder)]
    # The place of the code, as the server may have been started from another folder.
    code = (
        f"import sys; sys.path.insert(0, {str(Path(__file__).parents[2])!r}); "
        "from backend.helper.graphics import print_trial; print_trial()"
    )
    return [sys.executable, "-c", code]


def print_trial() -> int:
    """For the other process."""
    logging.basicConfig(level=logging.INFO, stream=sys.stderr)
    # Libraries may print as well, so the answer is the last line.
    print(json.dumps(try_card()), flush=True)
    # Some drivers crash while they are closed. The answer is known by then.
    os._exit(0)
