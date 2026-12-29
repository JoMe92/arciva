"""An app that is newer than its server has to know which edits that server would lose."""

import json
from pathlib import Path
from typing import Any, Iterator

from backend.app import schemas_edits
from backend.app.features import FEATURES

FILE = Path(__file__).parent / "fixtures" / "edit_fields.json"
KNOWN = json.loads(FILE.read_text())
Schema = dict[str, Any]


def _schemas() -> dict[str, Schema]:
    """Everything that can be in the edits of a photo and in a saved look, by model."""
    found: dict[str, Schema] = {}
    for model in (schemas_edits.QuickFixAdjustments, schemas_edits.LookIn):
        schema = model.model_json_schema(by_alias=True)
        found |= schema.pop("$defs")
        found[model.__name__] = schema
    return {name: schema for name, schema in found.items() if "properties" in schema}


def _models_in(schema: Any) -> Iterator[str]:
    if isinstance(schema, list):
        for part in schema:
            yield from _models_in(part)
    elif isinstance(schema, dict):
        if "$ref" in schema:
            yield schema["$ref"].split("/")[-1]
        for part in schema.values():
            yield from _models_in(part)


def test_every_field_of_the_edits_says_since_when_a_server_keeps_it() -> None:
    fields = {name: set(schema["properties"]) for name, schema in _schemas().items()}
    known = {name: set(entries) for name, entries in KNOWN["fields"].items()}
    # A new field: an older server leaves it out without an error. Add a name for it to
    # `features.py`, both to `edit_fields.json`, and the field to `newEdits.ts`, so that
    # the app does not send it there.
    assert fields == known
    names = {name for entries in KNOWN["fields"].values() for name in entries.values()}
    assert names - {"0.55"} <= set(FEATURES)


def test_the_interface_looks_for_all_new_fields() -> None:
    schemas = _schemas()
    new: dict[str, set[str]] = {}

    def walk(model: str, path: tuple[str, ...]) -> None:
        for field, schema in schemas[model]["properties"].items():
            here = (*path, field)
            feature = KNOWN["fields"][model][field]
            if feature != "0.55":
                # What is inside goes with it.
                new.setdefault(feature, set()).add(".".join(here))
                continue
            for inner in set(_models_in(schema)) & schemas.keys():
                walk(inner, here)

    walk("QuickFixAdjustments", ())
    assert {name: set(paths) for name, paths in KNOWN["paths"].items()} == new
