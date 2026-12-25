"""The sign of the helper next to the clock of Windows.

Without it, nobody would see that this computer works for another one while the window
is closed. Everything here is an addition: if it fails, the helper goes on without it.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from pathlib import Path

logger = logging.getLogger("arciva.helper")

#: What Windows shows at most.
_TITLE_LENGTH = 127


class Tray:
    def __init__(
        self,
        icon: Path,
        *,
        is_paused: Callable[[], bool],
        pause: Callable[[bool], None],
        open_window: Callable[[], None],
        stop: Callable[[], None],
    ) -> None:
        # Only in the package for Windows.
        import pystray
        from PIL import Image

        self._text = "Arciva helper"
        item, line = pystray.MenuItem, pystray.Menu.SEPARATOR
        menu = pystray.Menu(
            item(lambda _: self._text, None, enabled=False),
            line,
            item("Open Arciva", lambda *_: open_window(), default=True),
            item(
                "Pause",
                lambda *_: pause(not is_paused()),
                checked=lambda _: is_paused(),
            ),
            item("End until the next start", lambda *_: stop()),
        )
        with Image.open(icon) as picture:
            small = picture.convert("RGBA").resize((64, 64))
        self._icon = pystray.Icon("arciva-helper", small, self._text, menu)

    def show(self) -> None:
        self._icon.run_detached()

    def tell(self, text: str) -> None:
        if text == self._text:
            return
        self._text = text
        try:
            self._icon.title = f"Arciva helper: {text}"[:_TITLE_LENGTH]
            self._icon.update_menu()
        except Exception as exc:
            logger.info("the sign next to the clock does not change: %s", exc)

    def hide(self) -> None:
        try:
            self._icon.stop()
        except Exception as exc:
            logger.info("the sign next to the clock stays: %s", exc)
