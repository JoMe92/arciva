"""Slow devices must not keep connections to the database."""

from __future__ import annotations

import importlib
import pkgutil
from collections.abc import Iterator

from fastapi import APIRouter
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute


def _all(dependant: Dependant) -> Iterator[Dependant]:
    for part in dependant.dependencies:
        yield part
        yield from _all(part)


def test_routes_return_their_connection_before_they_answer(app):
    from backend.app import routers
    from backend.app.db import get_db

    modules = [
        importlib.import_module(f"{routers.__name__}.{module.name}")
        for module in pkgutil.iter_modules(routers.__path__)
    ]
    found = [
        route
        for module in modules
        for value in vars(module).values()
        if isinstance(value, APIRouter)
        for route in value.routes
        if isinstance(route, APIRoute)
    ]
    using = [
        (route.path, part.scope)
        for route in found
        for part in _all(route.dependant)
        if part.call is get_db
    ]
    assert len(using) > 100
    # Otherwise it is open until a slow device has received the whole answer.
    assert [path for path, scope in using if scope != "function"] == []
