"""Protect work in this window when its native close button is pressed."""

from __future__ import annotations

import logging
import sys
import threading
from collections.abc import Callable
from typing import Any

logger = logging.getLogger("arciva.desktop")

# Ask the very same listeners as the browser. This neither navigates nor fires
# pagehide (which would tell the server that the remaining photos won't arrive).
_CHECK = """
window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    ? 'safe' : document.documentElement.lang === 'de' ? 'de' : 'en'
"""


def _ask(parent: Any, language: str) -> bool:
    # Keep the native question independent of text supplied by a web page.
    german = language == "de"
    message = (
        "Noch nicht hochgeladene Fotos werden ausgelassen. Ungespeicherte "
        "Änderungen gehen verloren.\n\nArciva trotzdem schließen?"
        if german
        else "Photos that have not finished uploading will be left out. Unsaved "
        "changes will be lost.\n\nClose Arciva anyway?"
    )
    if sys.platform == "win32":
        from System.Windows import Forms

        answer = Forms.MessageBox.Show(
            parent,
            message,
            "Arciva",
            Forms.MessageBoxButtons.OKCancel,
            Forms.MessageBoxIcon.Warning,
            Forms.MessageBoxDefaultButton.Button2,
        )
        return answer == Forms.DialogResult.OK

    from PySide6.QtWidgets import QMessageBox

    box = QMessageBox(QMessageBox.Icon.Warning, "Arciva", message, parent=parent)
    stay = box.addButton(
        "Weiterarbeiten" if german else "Keep working",
        QMessageBox.ButtonRole.RejectRole,
    )
    leave = box.addButton(
        "Trotzdem schließen" if german else "Close anyway",
        QMessageBox.ButtonRole.DestructiveRole,
    )
    box.setDefaultButton(stay)
    box.setEscapeButton(stay)
    box.exec()
    return box.clickedButton() is leave


def _on_ui(parent: Any, call: Callable[[], None]) -> None:
    if sys.platform == "win32":
        from System import Action

        parent.BeginInvoke(Action(call))
    else:
        from PySide6.QtCore import QTimer

        QTimer.singleShot(0, parent, call)


def protect_close(window: Any) -> None:
    """Veto the first close. Only the window thread may ask and close it again."""
    allowed = False
    pending = False

    def decide(result: str | None) -> None:
        nonlocal allowed, pending
        try:
            if result == "safe" or _ask(window.native, result or "en"):
                allowed = True
                window.destroy()
        except Exception:
            allowed = False
            logger.exception("Could not close the window")
        finally:
            pending = False

    def check() -> None:
        # run_js waits for the UI thread on both Qt and WebView2. Bound the wait
        # so a stalled page still lets the user choose, ignoring any late answer.
        answers: list[str] = []

        def read() -> None:
            try:
                answers.append(window.run_js(_CHECK))
            except Exception:
                logger.warning("Could not check the window before closing")

        probe = threading.Thread(target=read, daemon=True)
        probe.start()
        probe.join(5)
        result = answers[0] if answers else None
        _on_ui(window.native, lambda: decide(result))

    def closing() -> bool:
        nonlocal allowed, pending
        if allowed or not window.events.before_load.is_set():
            allowed = False
            return True
        if not pending:
            pending = True
            threading.Thread(target=check, daemon=True).start()
        return False

    window.events.closing += closing
