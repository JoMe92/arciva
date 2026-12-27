"""The app for phones asks before something large crosses mobile data, so it has to know every
address with files. Who adds one decides here what it costs, and in ``Weight.kt``."""

import inspect
import json
from collections.abc import Iterator
from pathlib import Path

from fastapi.routing import APIRoute

LIST = Path(__file__).parent / "fixtures" / "file_addresses.json"
SENDS_FILES = ("FileResponse", "StreamingResponse", "Response(")


def routes_of(part: object) -> Iterator[APIRoute]:
    for route in getattr(part, "routes", []):
        if isinstance(route, APIRoute):
            yield route
            continue
        for name in ("original_router", "router", "app"):
            if inner := getattr(route, name, None):
                yield from routes_of(inner)
                break


def has_file(route: APIRoute) -> bool:
    signature = inspect.signature(route.endpoint)
    source = inspect.getsource(route.endpoint)
    default = getattr(route.response_class, "value", route.response_class)
    answer = f"{default.__name__} {signature.return_annotation} {source}"
    receives = "UploadFile" in str(signature) or "stream(" in source
    return receives or any(name in answer for name in SENDS_FILES)


def test_every_address_with_files_has_a_weight() -> None:
    # Not above: the other tests replace the login before the application is loaded.
    from backend.app.main import create_app

    found = {
        f"{sorted(route.methods)[0]} {route.path}"
        for route in routes_of(create_app())
        if has_file(route)
    }
    listed = json.loads(LIST.read_text())
    known = [address for group in listed.values() for address in group]
    assert len(known) == len(set(known))
    assert (
        found - set(known) == set()
    ), "Add them to file_addresses.json, and large ones to Weight.kt of the app."
    assert set(known) - found == set(), "They are gone, or have no file any more."
