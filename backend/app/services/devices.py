"""What a request tells about the device it comes from."""

from __future__ import annotations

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


def describe(request: Request) -> str:
    """Browser and system, as far as the browser tells: "Chrome on Android"."""
    agent = request.headers.get("user-agent", "")
    browser = next((name for part, name in _BROWSERS if part in agent), None)
    system = next((name for part, name in _SYSTEMS if part in agent), None)
    if browser and system:
        return f"{browser} on {system}"
    return browser or system or "Unknown device"


def address_of(request: Request) -> str | None:
    """The address of the device. Uvicorn takes it from a proxy only if it is trusted."""
    return request.client.host[:45] if request.client else None
