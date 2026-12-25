"""The graphics card of a helper. No real one is needed: the processor plays its part."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pytest

from backend.app.services import model_sessions, recognition_models
from backend.desktop import helping
from backend.helper import graphics
from backend.helper.graphics import Graphics, State, Unusable

LOOK = "compare_things.onnx"


class Session:
    """A model that answers with numbers that belong to what it sees."""

    def __init__(self, change=lambda results: results):
        self.change = change
        self.runs = 0

    class _Named:
        def __init__(self, name: str):
            self.name = name

    def get_inputs(self):
        return [self._Named("pixel_values")]

    def get_outputs(self):
        return [self._Named(n) for n in ("logits", "pred_boxes", "pooler_output")]

    def run(self, _, inputs):
        self.runs += 1
        [value] = inputs.values()
        random = np.random.default_rng(int(abs(value).sum()))
        results = [
            random.normal(size=(1, 300, 20)),
            random.random((1, 300, 4)),
            random.normal(size=(1, 768)),
        ]
        return self.change(results)


def _shuffled(results):
    order = np.random.default_rng(1).permutation(300)
    return [results[0][:, order], results[1][:, order], results[2] + 1e-4]


@pytest.mark.parametrize("name", list(graphics._TRIALS))
def test_the_card_may_only_differ_a_little(name):
    graphics.compare(name, Session(), Session(_shuffled))
    for change in (
        lambda r: [one * np.nan for one in r],
        lambda r: [np.zeros_like(one) for one in r],
        lambda r: [np.roll(r[0], 1, 2) * 0.5, 1 - r[1], np.roll(r[2], 1)],
    ):
        with pytest.raises(Unusable), np.errstate(all="ignore"):
            graphics.compare(name, Session(), Session(change))


def _command(code: str) -> list[str]:
    return [sys.executable, "-c", code]


@pytest.mark.parametrize(
    ("code", "expected"),
    [
        ('print("{\\"problem\\": \\"No card.\\"}")', "No card."),
        ("import os; os.abort()", "The driver of the graphics card has crashed."),
        ("print('noise')", "The driver of the graphics card has crashed."),
        (
            "import time; time.sleep(60)",
            "The graphics card did not answer.",
        ),
    ],
)
def test_the_processor_is_used_without_a_card(code, expected, monkeypatch):
    monkeypatch.setattr(graphics, "_model", Path)
    # A busy computer needs seconds to start and to end a process.
    monkeypatch.setattr(graphics, "_TRIAL_SECONDS", 3 if "sleep" in code else 60)
    card = Graphics(_command(code))
    assert card.state == State("untried")
    assert card.open(Path(LOOK)) is None
    assert card.state == State("unusable", expected)


def test_a_card_that_works(monkeypatch):
    monkeypatch.setattr(graphics, "_model", Path)
    monkeypatch.setattr(graphics, "_find_card", lambda: "card")
    monkeypatch.setattr(graphics, "_open", lambda path, card: (path.name, card))
    card = Graphics(_command(f"print({json.dumps(json.dumps({'card': 'X 1'}))})"))
    assert card.open(Path("find_faces.onnx")) is None
    assert card.state.word == "untried"
    assert card.open(Path(LOOK)) == (LOOK, "card")
    assert card.state == State("used", "X 1")


@pytest.mark.parametrize("breaks", ["raises", "nan"])
def test_no_photo_fails_with_the_card(breaks, monkeypatch):
    def broken(results):
        if breaks == "raises":
            raise RuntimeError("device lost")
        return [one * np.nan for one in results]

    on_card, processor = Session(broken), Session()
    monkeypatch.setattr(model_sessions, "card", lambda _: on_card)
    monkeypatch.setattr(model_sessions, "on_processor", lambda _: processor)
    session = model_sessions.open_for_photos(Path(LOOK))
    for _ in range(2):
        results = session.run(None, {"x": np.ones(3)})
        assert np.isfinite(results[2]).all()
    assert (on_card.runs, processor.runs) == (1, 2)


def test_a_server_never_uses_it(monkeypatch):
    assert model_sessions.card is None
    monkeypatch.setattr(model_sessions, "on_processor", lambda path: path)
    assert model_sessions.open_for_photos(Path(LOOK)) == Path(LOOK)


def test_the_pictures_for_the_trial_fit_to_the_models():
    sides = {
        "find_things.onnx": recognition_models._DETECTOR_SIDE,
        LOOK: recognition_models._LOOK_SIDE,
    }
    for name, (side, prepare, _) in graphics._TRIALS.items():
        value = prepare(graphics.trial_picture(side))
        assert value.shape == (1, 3, sides[name], sides[name])
        assert value.dtype == np.float32 and value.max() <= 1


def test_the_choice_is_remembered(tmp_path):
    assert helping.choices_of(tmp_path).get("graphics") is None
    helping.choices_of(tmp_path).set("graphics", True)
    assert helping.choices_of(tmp_path).get("graphics") is True
