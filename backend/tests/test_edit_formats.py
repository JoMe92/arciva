"""Perspective, grain like film, and looks as a step: what the server does with them."""

import copy
import json

import arciva_imaging
import pytest
from pydantic import ValidationError

from backend.app import models, schemas
from backend.app.services import edit_images, lookup_tables, quick_fixes, renderings
from backend.app.services.agent_orders import _with_style, _with_values
from backend.app.services.project_backup import SavedVersion
from backend.app.services.turning import turn_edits
from backend.app.storage import PosixStorage

from test_image_pipeline import _jpeg, add_photo  # noqa: F401
from test_lookup_tables import _add, _edits, photo  # noqa: F401

CORNERS = [[0.1, 0.0], [0.9, 0.05], [1.0, 1.0], [0.0, 0.95]]
GUIDES = {
    "mode": "vertical",
    "lines": [{"from": [0.1, 0.2], "to": [0.15, 0.9], "direction": "vertical"}],
    "strength": 1.1,
    "aspect": 0.25,
}
GEOMETRY = {"vertical": 0.1, "horizontal": 0.0, "corners": CORNERS, "guides": GUIDES}
GRAIN = {
    "amount": 0.4,
    "size": "medium",
    "profile": "bw-classic-400",
    "scale": 1.5,
    "roughness": 0.5,
    "format": "small",
    "color": 0.0,
    "shadows": 1.0,
    "midtones": 0.5,
    "highlights": 0.0,
    "seed": 4_000_000_000,
}
LOOK = {
    "id": "evening",
    "name": "Evening",
    "strength": 0.8,
    "adjustments": {
        "color": {"temperature": 0.4},
        "grain": {"amount": 0.2, "size": "fine"},
        "vignette": {"amount": -0.3},
    },
}
#: What a page from before an update can have saved.
OLD = {
    "exposure": {"exposure": 0.5},
    "grain": {"amount": 0.4, "size": "fine"},
    "geometry": {
        "vertical": 0.1,
        "horizontal": 0.0,
        "flipVertical": False,
        "flipHorizontal": True,
    },
    "layers": [{"id": "a", "adjustments": {"clarity": {"amount": 0.2}}, "mask": []}],
}


def _saved(edits: dict, before: dict | None = None) -> dict:
    wanted = schemas.QuickFixAdjustments.model_validate(edits)
    state = {"quick_fix": before} if before else None
    return (quick_fixes.merged_edits(state, wanted) or {}).get("quick_fix") or {}


def test_edits_without_the_new_formats_get_no_new_keys():
    saved = _saved(OLD)
    assert saved["grain"] == OLD["grain"] and saved["geometry"] == OLD["geometry"]
    assert "preset" not in saved["layers"][0] and "look" not in saved
    # Saving again changes nothing.
    assert _saved(saved, saved) == saved
    assert turn_edits({"quick_fix": saved}, 1)["quick_fix"]["geometry"].keys() == (
        OLD["geometry"].keys()
    )


def test_the_new_formats_are_kept_as_they_came():
    layer = {**OLD["layers"][0], "preset": "dodge"}
    saved = _saved(
        {"geometry": GEOMETRY, "grain": GRAIN, "look": LOOK, "layers": [layer]}
    )
    assert saved["geometry"]["corners"] == CORNERS
    assert saved["geometry"]["guides"] == GUIDES
    assert saved["grain"] == GRAIN
    assert saved["layers"][0]["preset"] == "dodge"
    look = saved["look"]
    assert (look["id"], look["name"], look["strength"]) == ("evening", "Evening", 0.8)
    assert look["adjustments"]["color"]["temperature"] == 0.4
    assert set(look["adjustments"]) == {"color", "grain", "vignette"}


@pytest.mark.parametrize(
    "edits",
    [
        {"geometry": {"corners": CORNERS[:3]}},
        {"geometry": {"corners": [[0, 0], [0, 0], [1, 1], [0, 1]]}},
        # The other way round, which would mirror the photo, and crossed.
        {"geometry": {"corners": [[1, 0], [0, 0], [0, 1], [1, 1]]}},
        {"geometry": {"corners": [[0, 0], [1, 1], [1, 0], [0, 1]]}},
        {"geometry": {"corners": [[0, 0], [99, 0], [99, 1], [0, 1]]}},
        {"geometry": {"guides": {**GUIDES, "lines": GUIDES["lines"] * 5}}},
        {"geometry": {"guides": {**GUIDES, "strength": 1.3}}},
        {"geometry": {"guides": {**GUIDES, "mode": "diagonal"}}},
        {"grain": {"amount": 0.2, "profile": "../secret"}},
        {"grain": {"amount": 0.2, "scale": 3}},
        {"grain": {"amount": 0.2, "seed": -1}},
        {"look": {**LOOK, "strength": 1.5}},
        {"look": {**LOOK, "adjustments": {"lut": {"externalId": "../secret"}}}},
        {"layers": [{"id": "a", "preset": "x" * 41}]},
    ],
)
def test_wrong_values_are_refused(edits):
    with pytest.raises(ValidationError):
        schemas.QuickFixAdjustments.model_validate(edits)


def test_a_look_step_has_only_what_the_renderer_can_mix():
    adjustments = {"crop": {"rotation": 3}, "layers": OLD["layers"], "profile": "x"}
    look = {**LOOK, "adjustments": {**LOOK["adjustments"], **adjustments}}
    saved = _saved({"look": look})["look"]["adjustments"]
    assert set(saved) == {"color", "grain", "vignette"}


def test_perspective_turns_with_the_photo():
    edits = {"quick_fix": _saved({"geometry": GEOMETRY})}
    turned = turn_edits(edits, 1)["quick_fix"]["geometry"]
    # The new top left is what was at the bottom left.
    assert turned["corners"][0] == pytest.approx([1 - 0.95, 0.0])
    assert turned["corners"][1] == pytest.approx([1.0, 0.1])
    [line] = turned["guides"]["lines"]
    assert line["direction"] == turned["guides"]["mode"] == "horizontal"
    assert line["from"] == pytest.approx([0.8, 0.1])
    assert turned["guides"]["aspect"] == -0.25
    # Still valid, and four turns are none.
    schemas.GeometrySettings.model_validate(turned)
    back = turn_edits(turn_edits(edits, 1), 3)["quick_fix"]["geometry"]
    assert sum(back["corners"], []) == pytest.approx(sum(CORNERS, []))
    assert back["guides"]["mode"] == "vertical"
    assert back["guides"]["lines"][0]["to"] == pytest.approx([0.15, 0.9])


def test_page_from_before_an_update_keeps_the_new_formats():
    before = _saved({"geometry": GEOMETRY, "grain": GRAIN, "look": LOOK})
    # It leaves out a geometry whose sliders do nothing, and what it does not know.
    after = _saved({"grain": {"amount": 0.6, "size": "medium"}}, before)
    assert after["geometry"] == {"corners": CORNERS, "guides": GUIDES}
    assert after["grain"] == {**GRAIN, "amount": 0.6}
    assert after["look"] == before["look"]
    # Switched off there.
    assert "grain" not in _saved({"exposure": {"exposure": 0.1}}, before)
    # Whoever knows looks also means what is missing.
    now = _saved({"look": None, "grain": {"amount": 0.6}}, before)
    assert now == {"grain": {"amount": 0.6, "size": "medium"}}


def test_a_saved_look_takes_nothing_of_the_photo():
    edits = {"geometry": GEOMETRY, "grain": GRAIN, "look": LOOK}
    look = schemas.LookAdjustments.model_validate(edits).model_dump(exclude_none=True)
    assert set(look) == {"grain"}
    assert "seed" not in look["grain"] and look["grain"]["profile"] == GRAIN["profile"]
    assert schemas.QuickFixAdjustments.model_validate(edits).grain.seed == GRAIN["seed"]


def test_the_assistant_copies_a_look_but_no_perspective_or_seed():
    style = _saved({"geometry": GEOMETRY, "grain": GRAIN, "look": LOOK})
    copied = _with_style(copy.deepcopy(style), {"exposure": {"exposure": 1}})
    assert "geometry" not in copied and "exposure" not in copied
    assert copied["look"] == style["look"]
    assert "seed" not in copied["grain"]
    own = {"geometry": {**GEOMETRY, "corners": CORNERS}, "grain": {"seed": 7}}
    copied = _with_style(copy.deepcopy(style), own)
    assert copied["geometry"] == own["geometry"]
    assert copied["grain"] == {**GRAIN, "seed": 7}
    assert copied["look"]["adjustments"]["grain"]["seed"] == 7


def test_the_assistant_changes_the_strength_of_a_look():
    action = {"values": {}, "relative": False, "advanced": {"look": {"strength": 0.3}}}
    changed = _with_values(action, {"look": copy.deepcopy(LOOK)})
    assert changed["look"] == {**LOOK, "strength": 0.3}
    assert _with_values(action, {}) == {}
    action["advanced"] = {"look": None}
    assert _with_values(action, {"look": LOOK}) == {}


@pytest.mark.asyncio
async def test_the_table_of_a_look_is_needed_like_that_of_the_photo(
    client, photo, add_photo, TestSessionLocal  # noqa: F811
):
    storage = PosixStorage.from_env()
    own, in_look = await _add(client, "Own"), await _add(client, "In the look")
    edits = {**_edits(own), "look": {**LOOK, "adjustments": _edits(in_look)}}
    wanted = schemas.QuickFixAdjustments.model_validate(edits)
    contents = {own["content"], in_look["content"]}

    # The renderer gets both files, also in the folder of a helper.
    values = json.loads(lookup_tables.for_renderer(storage, wanted))
    files = values["lut"]["file"], values["look"]["adjustments"]["lut"]["file"]
    assert files == tuple(
        str(storage.lookup_table(table["content"])) for table in (own, in_look)
    )
    values = json.loads(lookup_tables.for_renderer(storage, wanted, storage.uploads))
    file = values["look"]["adjustments"]["lut"]["file"]
    assert file == str(storage.uploads / f"{in_look['content']}.lut")
    settings = schemas.ExportJobSettings()
    details = renderings._details(
        renderings.Photo(
            photo.id,
            storage.originals / "a.jpg",
            settings,
            {"quick_fix": edits},
            0,
            storage.edit_images(photo.id),
            0,
        )
    )
    assert set(details["tables"]) == contents
    # Backups of a project contain both.
    version = SavedVersion(name="a", adjustments=edits)
    assert {t.externalId for t in version.adjustments.lookup_tables()} == contents

    # Tables that only a look step has stay on the disk.
    url = f"/v1/projects/{add_photo.project_id}/assets/{photo.id}"
    assert (await client.patch(f"{url}/quick-fix", json=edits)).is_success
    other = await _add(client, "In a version")
    body = {"name": "v", "adjustments": {"look": {"adjustments": _edits(other)}}}
    assert (await client.put(f"{url}/versions", json=body)).is_success
    async with TestSessionLocal() as db:
        assert contents | {other["content"]} <= await lookup_tables._in_edits(db)

    storage.lookup_table(in_look["content"]).unlink()
    assert edit_images.missing(storage, photo.id, wanted) == {in_look["content"]}
    assert (await client.patch(f"{url}/quick-fix", json=edits)).status_code == 422


@pytest.mark.asyncio
async def test_many_photos_get_the_new_formats(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    ids = [str((await add_photo(_jpeg(color=(9, 9, n)))).id) for n in (71, 72)]
    edits = {"geometry": GEOMETRY, "look": LOOK}
    items = [{"asset_id": photo_id, "adjustments": edits} for photo_id in ids]
    url = f"/v1/projects/{add_photo.project_id}/assets/quick-fix:batch"
    saved = (await client.post(url, json={"items": items})).json()
    assert not saved["refused"]
    for item in saved["items"]:
        quick_fix = item["metadata_state"]["edits"]["quick_fix"]
        assert quick_fix["look"]["name"] == "Evening"
        assert quick_fix["geometry"]["corners"] == CORNERS


@pytest.mark.parametrize("name", ["corners", "grain", "look", "preset"])
def test_the_native_module_reads_the_new_formats(tmp_path, name):
    """A renderer that does not know them yet must leave them out, and not fail."""
    edits = {
        "corners": {"geometry": GEOMETRY},
        "grain": {"grain": GRAIN},
        "look": {"look": LOOK},
        "preset": {"layers": [{**OLD["layers"][0], "preset": "dodge"}]},
    }[name]
    wanted = schemas.QuickFixAdjustments.model_validate(edits)
    changes = lookup_tables.for_renderer(PosixStorage.from_env(), wanted)
    target = tmp_path / "a.jpg"
    size = arciva_imaging.export_photo(_jpeg(), str(target), "JPEG", 90, changes)
    assert target.stat().st_size and min(size) > 0
    if name != "preset":
        assert arciva_imaging.edits_table(changes)


@pytest.mark.asyncio
async def test_a_database_of_an_earlier_version_gets_the_categories(tmp_path):
    from sqlalchemy import inspect, text
    from sqlalchemy.ext.asyncio import create_async_engine

    from backend.app.schema_utils import ensure_base_schema

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            await conn.execute(text("ALTER TABLE looks DROP COLUMN category"))
            await conn.execute(text("ALTER TABLE looks DROP COLUMN own"))
            await conn.execute(text("DROP TABLE layer_presets"))
        await ensure_base_schema(engine)
        async with engine.connect() as conn:
            columns = await conn.run_sync(lambda c: inspect(c).get_columns("looks"))
            assert {"category", "own"} <= {column["name"] for column in columns}
            tables = await conn.run_sync(lambda c: inspect(c).get_table_names())
            assert models.LayerPreset.__tablename__ in tables
    finally:
        await engine.dispose()
