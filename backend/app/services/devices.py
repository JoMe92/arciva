"""What a request tells about the device it comes from."""

from __future__ import annotations

import re

from fastapi import Request

_BROWSERS = (
    # The order matters: most browsers name others as well.
    ("Edg", "Edge"),
    ("OPR/", "Opera"),
    ("SamsungBrowser", "Samsung Internet"),
    ("Firefox", "Firefox"),
    ("FxiOS", "Firefox"),
    ("CriOS", "Chrome"),
    ("Chrome", "Chrome"),
    ("Safari", "Safari"),
)
_SYSTEMS = (
    ("iPhone", "iPhone"),
    ("iPad", "iPad"),
    ("Android", "Android"),
    ("Windows", "Windows"),
    ("CrOS", "ChromeOS"),
    ("Mac OS X", "Mac"),
    ("Linux", "Linux"),
)


# The apps for phones add this to the name of the browser that is built into the phone.
_APP = "ArcivaApp"
_MODEL = re.compile(r"Android [\d.]+; ([\w .+-]{2,40}?)(?: Build/|\))")


def describe(request: Request) -> str:
    """Browser and system, as far as the browser tells: "Chrome on Android"."""
    agent = request.headers.get("user-agent", "")
    system = next((name for part, name in _SYSTEMS if part in agent), None)
    if _APP in agent and system:
        model = _MODEL.search(agent)
        name = f"Arciva app on {system}"
        return f"{name} ({model[1]})" if model else name
    browser = next((name for part, name in _BROWSERS if part in agent), None)
    if browser and system:
        return f"{browser} on {system}"
    return browser or system or "Unknown device"


def address_of(request: Request) -> str | None:
    """The address of the device. Uvicorn takes it from a proxy only if it is trusted."""
    return request.client.host[:45] if request.client else None
