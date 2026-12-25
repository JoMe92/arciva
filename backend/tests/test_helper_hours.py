"""When a computer helps, and its sign next to the clock."""

from __future__ import annotations

import sys
from datetime import time
from types import SimpleNamespace

import pytest
from sqlalchemy import delete

from backend.app import models
from backend.app.services import helpers
from backend.desktop import helping
from backend.helper import hours, tasks
from backend.helper.tray import Tray

from test_accounts import account, browser, owner  # noqa: F401
from test_helpers import _until, connect, load, run  # noqa: F401


@pytest.mark.parametrize(
    "wanted, now, expected",
    [
        (None, "12:00", True),
        ("nonsense", "12:00", True),
        ("22:00-07:00", "21:59", False),
        ("22:00-07:00", "22:00", True),
        ("22:00-07:00", "03:00", True),
        ("22:00-07:00", "07:00", False),
        ("09:00-17:00", "12:00", True),
        ("09:00-17:00", "08:59", False),
        ("09:00-17:00", "17:00", False),
    ],
)
def test_hours(wanted, now, expected):
    assert hours.is_time(wanted, time.fromisoformat(now)) is expected


def test_reasons():
    assert hours.reason_to_wait(None, None) is None
    assert hours.reason_to_wait(None, True) == "paused_here"
    with pytest.raises(ValueError):
        hours.parse("07:00-07:00")


@pytest.mark.asyncio
async def test_it_waits_and_goes_on(run, monkeypatch, TestSessionLocal):  # noqa: F811
    from backend.helper import program

    monkeypatch.setattr(program, "_LOOK_SECONDS", 0.05)
    reason = {"now": "off_hours"}

    async def is_there():
        async with TestSessionLocal() as db:
            return await helpers.is_covered(db, helpers.COMBINE)

    work = {helpers.COMBINE: tasks.Work(tasks.combine, 1)}
    async with run(work=work, reason_to_wait=lambda: reason["now"]) as helper:

        async def is_state(word):
            return helper.status.state == word

        await _until(lambda: is_state("off_hours"))
        assert not await is_there()
        reason["now"] = None
        await _until(is_there)
        await _until(lambda: is_state("ready"))
        # The server takes over at once, and not only after a while.
        reason["now"] = "paused_here"
        await _until(lambda: is_state("paused_here"))

        async def is_gone():
            return not await is_there()

        await _until(is_gone)
    # Other tests count on the name.
    async with TestSessionLocal() as db:
        for table in (models.HelperWork, models.Helper):
            await db.execute(delete(table))
        await db.commit()


@pytest.mark.asyncio
async def test_choices_of_the_window(tmp_path, monkeypatch):
    side = helping.Helping(tmp_path, helping.Preferences(tmp_path / "p.json"))
    folder = helping.folder_of(tmp_path)
    folder.mkdir()
    await side.change(hours="22:00-07:00")
    await side.change(paused=True)
    choices = helping.choices_of(folder)
    assert (choices.get("hours"), choices.get("paused")) == ("22:00-07:00", True)
    await side.change(hours=None, paused=False)
    choices = helping.choices_of(folder)
    assert (choices.get("hours"), choices.get("paused")) == (None, False)


def test_the_sign_next_to_the_clock(tmp_path, monkeypatch):
    """With an invented library, as the real one is only there on Windows."""
    made = {}

    class Icon:
        def __init__(self, name, picture, title, menu):
            made.update(size=picture.size, menu=menu)
            self.title = title

        def update_menu(self):
            raise OSError("Windows does not want to")

        run_detached = stop = update_menu

    def item(text, action, **options):
        return SimpleNamespace(text=text, action=action, **options)

    class Menu(tuple):
        SEPARATOR = None

        def __new__(cls, *items):
            return tuple(one for one in items if one)

    library = SimpleNamespace(Icon=Icon, Menu=Menu, MenuItem=item)
    monkeypatch.setitem(sys.modules, "pystray", library)
    from backend.desktop.linux import icon_path

    calls = []
    paused = {"now": False}
    tray = Tray(
        icon_path(),
        is_paused=lambda: paused["now"],
        pause=lambda on: paused.update(now=on),
        open_window=lambda: calls.append("open"),
        stop=lambda: calls.append("stop"),
    )
    state, open_window, pause, end = made["menu"]
    tray.tell("Working " * 40)
    assert state.text(None).startswith("Working")
    assert len(tray._icon.title) == 127
    open_window.action(tray._icon, open_window)
    pause.action(tray._icon, pause)
    assert paused["now"] and pause.checked(None)
    pause.action(tray._icon, pause)
    end.action(tray._icon, end)
    assert calls == ["open", "stop"] and not paused["now"]
    # What fails there does not end the helper.
    tray.hide()
