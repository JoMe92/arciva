"""The native close button must ask the page before taking away its window."""

from __future__ import annotations

import sys
import threading
from collections.abc import Callable
from pathlib import Path
from queue import Queue
from unittest.mock import MagicMock

import pytest

from backend.desktop import __main__ as program
from backend.desktop import closing


@pytest.mark.parametrize("platform", ["win32", "linux"])
def test_close_window(
    platform: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    window, view = MagicMock(), MagicMock(settings={})
    register = window.events.closing.__iadd__
    view.create_window.return_value = window
    monkeypatch.setitem(sys.modules, "webview", view)
    monkeypatch.setattr(program, "let_downloads_work", lambda: None)
    monkeypatch.setattr(program, "_can_isolate_pages", lambda: True)
    monkeypatch.setattr(sys, "platform", platform)

    assert program._show("http://127.0.0.1:1", tmp_path, check=False)
    register.assert_called_once()
    request = register.call_args.args[0]

    ui = threading.current_thread()
    callbacks: Queue[Callable[[], None]] = Queue()
    monkeypatch.setattr(closing, "_on_ui", lambda parent, call: callbacks.put(call))
    ask = MagicMock(side_effect=[False, True])
    monkeypatch.setattr(closing, "_ask", ask)

    def probe(script: str) -> str:
        assert threading.current_thread() is not ui
        assert "beforeunload" in script and "cancelable: true" in script
        return "de"

    window.run_js.side_effect = probe
    # pywebview calls closing again on destroy.
    closed: list[bool] = []
    window.destroy.side_effect = lambda: closed.append(request())

    assert request() is False
    assert request() is False
    callbacks.get(timeout=5)()
    window.run_js.assert_called_once()
    ask.assert_called_once_with(window.native, "de")
    assert closed == []

    # Keep working. The next click must check again and can now be confirmed.
    assert request() is False
    callbacks.get(timeout=5)()
    assert ask.call_count == window.run_js.call_count == 2
    assert closed == [True]
    assert callbacks.empty()


def test_only_a_clear_answer_allows_closing_without_asking(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    window = MagicMock()
    register = window.events.closing.__iadd__
    callbacks: Queue[Callable[[], None]] = Queue()
    monkeypatch.setattr(closing, "_on_ui", lambda parent, call: callbacks.put(call))
    ask = MagicMock(return_value=False)
    monkeypatch.setattr(closing, "_ask", ask)
    closing.protect_close(window)
    request = register.call_args.args[0]

    window.run_js.side_effect = [RuntimeError(), None, "safe"]
    for _ in range(2):
        assert request() is False
        callbacks.get(timeout=5)()
        window.destroy.assert_not_called()
    assert ask.call_count == 2

    assert request() is False
    callbacks.get(timeout=5)()
    assert ask.call_count == 2
    window.destroy.assert_called_once()


def test_windows_defaults_to_cancel(monkeypatch: pytest.MonkeyPatch) -> None:
    parent, windows = MagicMock(), MagicMock()
    monkeypatch.setitem(sys.modules, "System.Windows", windows)
    monkeypatch.setattr(sys, "platform", "win32")
    forms = windows.Forms
    show = forms.MessageBox.Show
    show.side_effect = [forms.DialogResult.Cancel, forms.DialogResult.OK]

    assert not closing._ask(parent, "de")
    owner, message, _, buttons, _, default = show.call_args.args
    assert owner is parent
    assert "Arciva trotzdem schließen?" in message
    assert buttons == forms.MessageBoxButtons.OKCancel
    assert default == forms.MessageBoxDefaultButton.Button2
    assert closing._ask(parent, "en")
    assert "Close Arciva anyway?" in show.call_args.args[1]
