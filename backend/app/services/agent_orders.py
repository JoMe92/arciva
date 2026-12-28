"""Changes of the assistant to many photos, as orders the server keeps.

An order is stored with a row for each of its photos before anybody is asked. So it goes
on after a stop, a limit of the plan or a restart without another search, and nothing is
done twice: each batch saves the edits of its photos, what they were before and the
progress together.

Orders that develop photos are carried out here, without a request for each photo. For
the others, such as rating, the tools ask the API in batches and note them here.
"""

from __future__ import annotations

import asyncio
import copy
import hashlib
import json
import logging
import secrets
from collections import Counter
from collections.abc import Callable, Collection, Iterable, Sequence
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import StrEnum
from itertools import groupby
from typing import Any, Protocol
from uuid import UUID, uuid4

import numpy as np
from pydantic import ValidationError
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import db as database
from .. import models, schemas
from ..db import belongs_to
from ..storage import PosixStorage
from . import (
    cropping,
    edit_images,
    film_profiles,
    look_match,
    quick_fixes,
    suggestions,
)
from .looks import STEP_VALUES, full
from .metadata_states import new_state
from .pairing import is_raw

logger = logging.getLogger(__name__)

Adjustments = dict[str, Any]
#: A photo, and the project whose edits are meant.
Place = tuple[str, str | None]

#: The group and field of each slider, and its range.
SLIDERS = {
    "exposure": ("exposure", "exposure", -4, 4),
    "contrast": ("exposure", "contrast", 0.2, 2),
    "highlights": ("exposure", "highlights", -1, 1),
    "shadows": ("exposure", "shadows", -1, 1),
    "temperature": ("color", "temperature", -1, 1),
    "tint": ("color", "tint", -1, 1),
    "vibrance": ("color", "vibrance", -1, 1),
    "saturation": ("color", "saturation", -1, 1),
    "clarity": ("clarity", "amount", -1, 1),
    "dehaze": ("dehaze", "amount", 0, 1),
    "sharpen": ("sharpen", "amount", 0, 1),
    "vignette": ("vignette", "amount", -1, 1),
}
#: These depend on the single photo.
LIGHT = ("calibration", "neutral")
FRAMING = ("film", *LIGHT, "crop", "geometry", "distortion", "retouch")
PROFILES = ("profile", "ownProfile")
#: What the edits of a look build on. The profile develops a RAW photo.
BASIS = (*FRAMING, *PROFILES, "layers")
#: They only make sense as a whole.
WHOLE = ("crop", "pointColors", "calibration", "neutral", "lut", *PROFILES)

#: Photos that are saved together. Few enough that nobody notices the lock.
BATCH = {
    "values": 40,
    "style": 40,
    "look": 40,
    "correct": 24,
    "film": 24,
    "match": 1,
}
#: The rest of the time belongs to the requests of the page.
PAUSE_SHARE = 0.25
MAX_PAUSE = 0.5
#: How often in a row a batch may fail before the order ends.
ATTEMPTS = 3
_ROWS = 2000


class State(StrEnum):
    WAITING = "waiting"
    #: Asked for, but the answer was not noted. Only for orders that use the API.
    BEGUN = "begun"
    CHANGED = "changed"
    #: Had these values already.
    SAME = "same"
    #: Should be developed as film, but is probably no scan. See `_no_scan`.
    NO_SCAN = "no_scan"
    #: Cannot be changed, for example without a preview or a project.
    REFUSED = "refused"
    UNDONE = "undone"
    #: Somebody has changed it since, so it was not taken back.
    KEPT = "kept"


#: Orders the server carries out by itself.
_OWN_KINDS = tuple(BATCH)


@dataclass
class Order:
    id: UUID
    action: dict[str, Any]
    words: dict[str, Any]
    agreed: bool
    numbers: Counter[str] = field(default_factory=Counter)

    @property
    def total(self) -> int:
        return sum(self.numbers.values())

    @property
    def left(self) -> int:
        return self.numbers[State.WAITING] + self.numbers[State.BEGUN]

    @property
    def wanted(self) -> int:
        """Without photos that could not be changed from the start."""
        return self.total - self.words.get("refused", 0)

    @property
    def is_own(self) -> bool:
        return self.action["kind"] in _OWN_KINDS

    def move(self, before: str, after: str, number: int = 1) -> None:
        self.numbers[before] -= number
        self.numbers[after] += number


class Api(Protocol):
    async def json(self, method: str, path: str, **kwargs: Any) -> Any: ...
    async def __call__(self, method: str, path: str, **kwargs: Any) -> Any: ...


class Turn(Protocol):
    """The answer the order belongs to, see ``agent``."""

    id: UUID
    user_id: UUID
    orders: list[Order]
    undo: list[dict[str, Any]]

    def check(self) -> None: ...
    def note_changed(self, places: Iterable[Place]) -> list[str]: ...
    def forget_changed(self, photos: Iterable[str]) -> None: ...
    def can_undo(self, **change: Any) -> None: ...
    def write(self, row: models.AgentTurn) -> None: ...


# What is done to a photo


#: Color and black and white each have their own.
TONING = ("colorGrading", "splitToning")


def _colors_back(adjustments: Adjustments) -> None:
    """What the interface has set aside for black and white, as in `colorOrGray.ts`."""
    settings = adjustments.get("blackWhite") or {}
    waiting = settings.pop("aside", None) or {}
    aside = {k: v for k, v in waiting.items() if k not in TONING}
    if toning := {k: v for k, v in waiting.items() if k in TONING}:
        settings["aside"] = toning
    color = {k: aside[k] for k in ("saturation", "vibrance") if aside.get(k)}
    if color:
        own = {k: v for k, v in (adjustments.get("color") or {}).items() if v}
        adjustments["color"] = {**color, **own}
    for group in ("hsl", "pointColors"):
        if aside.get(group) and not adjustments.get(group):
            adjustments[group] = aside[group]


def _switch_toning(adjustments: Adjustments) -> None:
    """The toning of the other side waits, as in `colorOrGray.ts`."""
    settings = adjustments.get("blackWhite") or {}
    aside = dict(settings.get("aside") or {})
    for group in TONING:
        shown, waiting = adjustments.pop(group, None), aside.pop(group, None)
        if waiting:
            adjustments[group] = waiting
        if shown:
            aside[group] = shown
    settings = {k: v for k, v in settings.items() if k != "aside"}
    if aside:
        settings["aside"] = aside
    if settings:
        adjustments["blackWhite"] = settings


#: What grain of a film begins with, as in `GrainFilms.tsx`.
_START_AMOUNT = 0.35
#: The pattern of grain without a number in the renderer.
_STANDARD_SEED = 42


def _put_grain(adjustments: Adjustments, wanted: Adjustments | None) -> None:
    """Changes the grain that the photo has now, also that of its look, as the interface
    does in `edits/detail.ts`."""
    look = adjustments.get("look") or {}
    of_look = (look.get("adjustments") or {}).get("grain") or {}
    strength = look.get("strength", 1)
    from_look = bool(of_look.get("amount") and strength)
    own = adjustments.get("grain") or {}
    if not (own.get("amount") or own.get("profile") or own.get("seed") is not None):
        own = {}
        if from_look:
            amount = round(of_look["amount"] * strength, 4)
            own = {"seed": _STANDARD_SEED, **of_look, "amount": amount}
    if wanted is None:
        adjustments.pop("grain", None)
        if from_look:
            # Without a number, the grain of the look would come back.
            seed = own.get("seed", _STANDARD_SEED)
            adjustments["grain"] = {"amount": 0.0, "size": "medium", "seed": seed}
        return
    grain = {**own, **wanted}
    film = wanted.get("profile")
    if film and film != own.get("profile"):
        if "color" not in wanted:
            # Each film has colors of its own.
            grain.pop("color", None)
        if "amount" not in wanted and not own.get("amount"):
            grain["amount"] = _START_AMOUNT
    if grain.get("seed") is None and (grain.get("profile") or from_look):
        # Two photos with the same pattern would look like a layer of dirt.
        grain["seed"] = _STANDARD_SEED if from_look else secrets.randbits(32)
    adjustments["grain"] = grain


def put_advanced(adjustments: Adjustments, advanced: Adjustments) -> None:
    if "blackWhite" in advanced:
        settings = advanced["blackWhite"]
        before = adjustments.get("blackWhite")
        gray = before is not None and before.get("enabled", True)
        wanted = settings is not None and settings.get("enabled", gray or not before)
        if gray != wanted:
            _switch_toning(adjustments)
        if not wanted:
            _colors_back(adjustments)
    for group, settings in advanced.items():
        if group == "grain":
            _put_grain(adjustments, settings)
        elif settings is None:
            adjustments.pop(group, None)
        elif group == "look" and not (
            "look" in adjustments or "adjustments" in settings
        ):
            # A strength alone is no look.
            continue
        elif group in WHOLE:
            adjustments[group] = settings
            if group == "profile":
                # An own one counts first.
                adjustments.pop("ownProfile", None)
        else:
            adjustments[group] = {**(adjustments.get(group) or {}), **settings}


def _with_values(action: dict[str, Any], adjustments: Adjustments) -> Adjustments:
    for name, value in action["values"].items():
        group, field_, low, high = SLIDERS[name]
        own = adjustments.setdefault(group, {})
        if action["relative"]:
            value += own.get(field_, 1 if name == "contrast" else 0)
        own[field_] = round(min(high, max(low, value)), 3)
    put_advanced(adjustments, action["advanced"])
    return adjustments


def _grains(adjustments: Adjustments) -> list[dict[str, Any]]:
    in_look = (adjustments.get("look") or {}).get("adjustments") or {}
    return [x["grain"] for x in (adjustments, in_look) if x.get("grain")]


def _with_own_grain(style: Adjustments, adjustments: Adjustments) -> None:
    """Two photos with the same pattern would look like a layer of dirt."""
    own = [x["seed"] for x in _grains(adjustments) if x.get("seed") is not None]
    for grain in _grains(style):
        grain.pop("seed", None)
        if own:
            grain["seed"] = own[0]


def _with_style(style: Adjustments, adjustments: Adjustments) -> Adjustments:
    """Replaces everything that does not depend on the single photo."""
    _with_own_grain(style, adjustments)
    framing = {k: v for k, v in adjustments.items() if k in FRAMING}
    copied = {k: v for k, v in style.items() if k not in FRAMING}
    # Layers that were painted or found belong to their photo.
    layers = [x for x in copied.pop("layers", []) if not schemas.is_drawn(x)]
    layers += filter(schemas.is_drawn, adjustments.get("layers", []))
    if layers:
        copied["layers"] = layers[-schemas.MAX_LAYERS :]
    before = _profile_below(adjustments)
    if not any(name in copied for name in PROFILES):
        copied |= before
    if (copied.get("look") or {}).get("profiles"):
        copied["look"]["profiles"]["before"] = before
    return {**copied, **framing}


#: Marks layers that came with a look, as `lookSteps.ts` does.
LAYER_OF_LOOK = "look"


def _profile(values: Adjustments) -> Adjustments:
    return {k: v for k, v in values.items() if k in PROFILES and v}


def _profile_below(adjustments: Adjustments) -> Adjustments:
    """The camera profile without the look: the one before it, unless somebody chose
    another one since. The same as `profileBelow` in `edits/looks.ts`."""
    now = _profile(adjustments)
    profiles = (adjustments.get("look") or {}).get("profiles")
    if not profiles or _profile(profiles.get("set") or {}) != now:
        return now
    return _profile(profiles.get("before") or {})


def _without_values_of(
    look: Adjustments, adjustments: Adjustments
) -> Adjustments | None:
    """A photo that has all values of the look in its sliders would get them twice. Then
    this is the photo without them, as in `lookSteps.ts`. Otherwise it is None."""
    wanted, own = full(look), full(adjustments)
    if any(own.get(name) != value for name, value in wanted.items()):
        return None
    if any(
        look.get(name) != adjustments.get(name) for name in PROFILES if name in look
    ):
        return None

    def content(layer: dict[str, Any]) -> dict[str, Any]:
        return {k: v for k, v in layer.items() if k not in ("id", "preset")}

    layers = [
        layer
        for layer in adjustments.get("layers") or []
        if layer.get("preset") != LAYER_OF_LOOK
    ]
    for layer in look.get("layers") or []:
        if schemas.is_drawn(layer):
            continue
        same = next((x for x in layers if content(x) == content(layer)), None)
        if same is None:
            return None
        layers.remove(same)
    rest = {k: v for k, v in adjustments.items() if k not in wanted}
    return {**rest, "layers": layers}


def _with_look(look: dict[str, Any], adjustments: Adjustments) -> Adjustments:
    """Puts a saved look over the photo, as the interface does in `lookSteps.ts`."""
    values = look["adjustments"]
    before = _profile_below(adjustments)
    step = {k: v for k, v in values.items() if k in STEP_VALUES}
    # Of a look over another one, only a part came from the sliders of a photo.
    own_values = look.get("own")
    rest = _without_values_of(values if own_values is None else own_values, adjustments)
    if step.get("grain"):
        in_look = (adjustments.get("look") or {}).get("adjustments") or {}
        own = (adjustments.get("grain") if rest else None) or in_look.get("grain")
        # A photo keeps its pattern, also the one without a number.
        seed = own.get("seed") if own else secrets.randbits(32)
        if seed is not None:
            step["grain"]["seed"] = seed
    if rest is not None:
        adjustments = rest
    layers = [
        {**layer, "id": uuid4().hex[:12], "preset": LAYER_OF_LOOK}
        for layer in values.get("layers", [])
        if not schemas.is_drawn(layer)
    ]
    layers += [
        layer
        for layer in adjustments.pop("layers", None) or []
        if layer.get("preset") != LAYER_OF_LOOK
    ]
    if layers:
        adjustments["layers"] = layers[-schemas.MAX_LAYERS :]
    name = {"id": look["id"], "name": look["name"]}
    step = {**name, "strength": 1.0, "adjustments": step}
    # It develops the photo and cannot be mixed in.
    profile = _profile(values) or before
    if profile != before:
        step["profiles"] = {"set": profile, "before": before}
    for key in PROFILES:
        adjustments.pop(key, None)
    return {**adjustments, **profile, "look": step}


def _corrected(
    action: dict[str, Any], adjustments: Adjustments, found: dict[str, Any]
) -> Adjustments:
    if action["exposure"] and found.get("exposure"):
        adjustments["exposure"] = found["exposure"]
    if action["white_balance"] and found.get("color"):
        adjustments["color"] = {**adjustments.get("color", {}), **found["color"]}
    # A crop that somebody chose is not replaced.
    if action["straighten"] and found.get("crop") and not adjustments.get("crop"):
        adjustments["crop"] = found["crop"]
    return adjustments


def _fits(action: dict[str, Any], adjustments: Adjustments) -> bool:
    """Whether the scan is developed already, as the kind of film that is wanted."""
    film = adjustments.get("film")
    return bool(film and (not action["kinds"] or film["kind"] in action["kinds"]))


def _no_scan(asset: models.Asset, found: dict[str, Any] | None = None) -> bool:
    """Whether this is probably a photo of a digital camera, which film development
    would turn into a negative. Slides look the same, so only the user knows."""
    if asset.film:
        return False
    # Scanners write their name as well, but have no lens.
    if asset.lens or (asset.camera and is_raw(asset)):
        return True
    return bool(found and found["kind"] == "slide")


def _developed(
    action: dict[str, Any], adjustments: Adjustments, found: dict[str, Any] | None
) -> Adjustments | None:
    film, profile = adjustments.get("film"), action["profile"]
    if _fits(action, adjustments):
        if profile:
            adjustments["film"] = film_profiles.with_profile(film or {}, profile)
        return adjustments
    if found is None:
        return None
    adjustments["film"] = film_profiles.started(found, film, profile)
    # A crop that somebody chose is not replaced.
    if found.get("crop") and not adjustments.get("crop"):
        adjustments["crop"] = found["crop"]
    return adjustments


def _basis(adjustments: Adjustments) -> Adjustments:
    return {k: v for k, v in adjustments.items() if k in BASIS}


def _matched(adjustments: Adjustments, found: dict[str, Any]) -> Adjustments:
    kept = {"denoise": adjustments["denoise"]} if "denoise" in adjustments else {}
    return {**found["adjustments"], **kept, **found["basis"]}


def pack_look(look: look_match.Look) -> dict[str, Any]:
    return {
        name: value.tolist() if isinstance(value, (np.ndarray, np.generic)) else value
        for name, value in vars(look).items()
    }


def _unpack_look(packed: dict[str, Any]) -> look_match.Look:
    return look_match.Look(
        **{
            name: np.array(value) if isinstance(value, list) else value
            for name, value in packed.items()
        }
    )


def _framed(
    action: dict[str, Any],
    before: Adjustments,
    wanted: Adjustments,
    size: tuple[int, int] | None,
) -> Adjustments:
    """The same, but a photo that the assistant turns gets no empty corners."""
    crop = (action.get("advanced") or {}).get("crop")
    if not crop:
        return wanted
    if "rect" not in crop and "aspect_ratio" not in crop:
        # It wanted another angle, and not to lose the frame of the user.
        crop = {**(before.get("crop") or {}), **crop}
    if crop.get("rotation"):
        if size is None:
            raise ValueError("The size of the photo is not known yet.")
        crop = cropping.without_empty_corners(crop, size)
    return {**wanted, "crop": crop}


class _Later(Exception):
    """Somebody has changed the photo while it was measured."""


def _edited(
    action: dict[str, Any], before: Adjustments, found: dict[str, Any] | None
) -> Adjustments | None:
    """The new adjustments, or None if this photo cannot have them."""
    adjustments = copy.deepcopy(before)
    kind = action["kind"]
    if kind == "values":
        return _with_values(action, adjustments)
    if kind == "style":
        if action["style"] is None:
            # Without its film, a negative would be all that is left.
            return {k: v for k, v in adjustments.items() if k == "film"}
        return _with_style(copy.deepcopy(action["style"]), adjustments)
    if kind == "look":
        return _with_look(copy.deepcopy(action["look"]), adjustments)
    if kind == "film":
        return _developed(action, adjustments, found)
    if found is None:
        return None
    if kind == "correct":
        return _corrected(action, adjustments, found)
    if found["basis"] != _basis(before):
        raise _Later
    return _matched(adjustments, found)


# What has to be measured first


async def _measure(
    db: AsyncSession,
    api: Api,
    user_id: UUID,
    action: dict[str, Any],
    batch: Sequence[models.AgentOrderPhoto],
) -> dict[UUID, dict[str, Any]]:
    """What a photo needs, found without holding up anybody who saves something."""
    if action["kind"] not in ("correct", "match", "film"):
        return {}
    assets = {
        asset.id: asset
        for asset in await db.scalars(
            select(models.Asset).where(
                models.Asset.id.in_([row.asset_id for row in batch]),
                belongs_to(models.Asset.user_id, user_id),
            )
        )
    }
    before = {
        (link.asset_id, link.project_id): _quick_fix(state)
        for link, state in (await _links(db, user_id, batch)).values()
    }
    known = {
        row.asset_id: before[row.asset_id, row.project_id]
        for row in batch
        if row.asset_id in assets and (row.asset_id, row.project_id) in before
    }
    # Reading the previews must not keep the connection.
    db.expunge_all()
    await db.rollback()
    if action["kind"] == "correct":
        films = {photo: own["film"] for photo, own in known.items() if own.get("film")}
        wanted = [assets[photo] for photo in known]
        return await suggestions.suggest(wanted, PosixStorage.from_env(), films)
    if action["kind"] == "film":
        scans = [assets[id_] for id_, own in known.items() if not _fits(action, own)]
        sure = action["is_film"]
        trusted = {scan.id for scan in scans if sure or known[scan.id].get("film")}
        return await _analysed(scans, action["kinds"], trusted)
    look, found = _unpack_look(action["look"]), {}
    for photo, own in known.items():
        basis = _basis(own)
        source = await _rendered(api, photo, basis)
        width = assets[photo].width or 0
        result = await asyncio.to_thread(
            look_match.match, source, look, action["tone"], action["color"], width
        )
        found[photo] = {"adjustments": result.adjustments, "basis": basis}
    return found


async def _analysed(
    scans: list[models.Asset],
    kinds: list[film_profiles.Kind],
    trusted: Collection[UUID],
) -> dict[UUID, dict[str, Any]]:
    """`trusted` are film for sure. The others get `no_scan` if they look otherwise."""
    storage = PosixStorage.from_env()
    no_scan = {
        scan.id: {"no_scan": True}
        for scan in scans
        if scan.id not in trusted and _no_scan(scan)
    }
    scans = [scan for scan in scans if scan.id not in no_scan]
    # Only without a kind does the analysis tell whether there is the base of a film.
    found = await suggestions.analyse_film(scans, storage)
    for scan in scans:
        if scan.id not in trusted and _no_scan(scan, found.get(scan.id)):
            no_scan[scan.id] = {"no_scan": True}
    found |= no_scan
    others = [
        scan
        for scan in scans
        if kinds
        and scan.id in found
        and scan.id not in no_scan
        and found[scan.id]["kind"] not in kinds
    ]
    if others:
        found |= await suggestions.analyse_film(others, storage, kinds[0])
    return found


async def _rendered(api: Api, photo: UUID, adjustments: Adjustments) -> bytes:
    part = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": 768}
    body = {**part, "adjustments": adjustments or None}
    return (await api("POST", f"/v1/assets/{photo}/region", json=body)).content


# Storing and finding orders


async def projects_of(
    user_id: UUID, photos: Sequence[str]
) -> dict[str, dict[str, str]]:
    """The projects of each photo with their titles, the one it was added to last at the
    end. Lacks photos that are not there, such as those in the trash."""
    link, project, asset = models.ProjectAsset, models.Project, models.Asset
    found: dict[str, dict[str, str]] = {}
    async with database.SessionLocal() as db:
        for start in range(0, len(photos), _ROWS):
            ids = [UUID(photo) for photo in photos[start : start + _ROWS]]
            rows = await db.execute(
                select(asset.id, project.id, project.title)
                .outerjoin(link, link.asset_id == asset.id)
                .outerjoin(project, project.id == link.project_id)
                .where(
                    asset.id.in_(ids),
                    belongs_to(asset.user_id, user_id),
                    asset.status == models.AssetStatus.READY,
                )
                .order_by(link.added_at)
            )
            for photo, project_id, title in rows:
                places = found.setdefault(str(photo), {})
                if project_id:
                    places[str(project_id)] = title
    return found


def _mark(places: Iterable[Place]) -> str:
    """The same for the same photos, in any order."""
    named = sorted(f"{photo}/{project}" for photo, project in places)
    return hashlib.sha256("\n".join(named).encode()).hexdigest()


def key_of(action: dict[str, Any], places: Iterable[Place]) -> str:
    return f"{json.dumps(action, sort_keys=True)} {_mark(places)}"


async def create(
    turn: Turn,
    action: dict[str, Any],
    words: dict[str, Any],
    places: Sequence[Place],
    *,
    refused: Sequence[str] = (),
    suggested: Collection[str] = (),
    agreed: bool = False,
) -> Order:
    """Keeps what is to be done, before the user is asked.

    refused: photos that cannot be changed. suggested: photos that only have the stars
    the user named because the AI suggested them.
    """
    words = {**words, "key": key_of(action, places), "refused": len(refused)}
    order = Order(uuid4(), action, words, agreed)
    rows = [
        {
            "order_id": order.id,
            "number": number,
            "asset_id": UUID(photo),
            "project_id": UUID(project) if project else None,
            "state": State.WAITING,
        }
        for number, (photo, project) in enumerate(places)
    ]
    rows += [
        {
            "order_id": order.id,
            "number": number,
            "asset_id": UUID(photo),
            "project_id": None,
            "state": State.REFUSED,
        }
        for number, photo in enumerate(refused, start=len(rows))
    ]
    order.numbers.update(row["state"] for row in rows)
    order.words["suggested"] = [
        number for number, (photo, _) in enumerate(places) if photo in suggested
    ]
    async with database.SessionLocal() as db:
        db.add(
            models.AgentOrder(
                id=order.id,
                user_id=turn.user_id,
                turn_id=turn.id,
                number=len(turn.orders),
                action=action,
                words=order.words,
                agreed=agreed,
            )
        )
        await db.flush()
        for start in range(0, len(rows), _ROWS):
            await db.execute(
                insert(models.AgentOrderPhoto), rows[start : start + _ROWS]
            )
        await db.commit()
    turn.orders.append(order)
    return order


async def load(db: AsyncSession, turn_id: UUID) -> list[Order]:
    rows = await db.scalars(
        select(models.AgentOrder)
        .where(models.AgentOrder.turn_id == turn_id)
        .order_by(models.AgentOrder.number)
    )
    orders = [Order(row.id, row.action, row.words, row.agreed) for row in rows]
    photo = models.AgentOrderPhoto
    counted = await db.execute(
        select(photo.order_id, photo.state, func.count())
        .where(photo.order_id.in_([order.id for order in orders]))
        .group_by(photo.order_id, photo.state)
    )
    numbers: dict[UUID, Counter[str]] = {}
    for order_id, state, number in counted:
        numbers.setdefault(order_id, Counter())[state] = number
    for order in orders:
        order.numbers = numbers.get(order.id, Counter())
    return orders


async def photos_in(
    db: AsyncSession,
    order_ids: Collection[UUID],
    *states: State,
    limit: int | None = None,
) -> list[str]:
    photo = models.AgentOrderPhoto
    found = await db.scalars(
        select(photo.asset_id)
        .where(photo.order_id.in_(order_ids), photo.state.in_(states))
        .order_by(photo.order_id, photo.number)
        .limit(limit)
    )
    return list(dict.fromkeys(map(str, found)))


async def agree(order: Order, *, only_own_stars: bool = False) -> None:
    """The user has said yes, to all photos or to those with their own stars."""
    photo = models.AgentOrderPhoto
    async with database.SessionLocal() as db:
        if only_own_stars:
            for start in range(0, len(order.words["suggested"]), 500):
                numbers = order.words["suggested"][start : start + 500]
                await db.execute(
                    delete(photo).where(
                        photo.order_id == order.id, photo.number.in_(numbers)
                    )
                )
            order.numbers[State.WAITING] -= len(order.words["suggested"])
        await db.execute(
            update(models.AgentOrder)
            .where(models.AgentOrder.id == order.id)
            .values(agreed=True)
        )
        await db.commit()
    order.agreed = True


async def give_up(turn: Turn, order: Order) -> None:
    """The user has said no, so there is nothing to go on with."""
    async with database.SessionLocal() as db:
        await db.execute(
            delete(models.AgentOrder).where(models.AgentOrder.id == order.id)
        )
        await db.commit()
    turn.orders.remove(order)


# Carrying them out


def _quick_fix(state: models.MetadataState | None) -> Adjustments:
    return ((state.edits if state else None) or {}).get("quick_fix") or {}


async def _links(
    db: AsyncSession,
    user_id: UUID,
    batch: Sequence[models.AgentOrderPhoto],
    *,
    lock: bool = False,
) -> dict[tuple[UUID, UUID | None], tuple[models.ProjectAsset, Any]]:
    """The photos of the batch that are still in their projects, and their edits."""
    link, state = models.ProjectAsset, models.MetadataState
    links = {
        (found.asset_id, found.project_id): found
        for found in await db.scalars(
            # Not those in the trash, see `_hide_deleted`.
            select(link)
            .join(models.Asset, models.Asset.id == link.asset_id)
            .where(
                link.asset_id.in_([row.asset_id for row in batch]),
                belongs_to(link.user_id, user_id),
            )
        )
    }
    query = select(state).where(state.link_id.in_([x.id for x in links.values()]))
    states = {
        found.link_id: found
        for found in await db.scalars(query.with_for_update() if lock else query)
    }
    return {place: (found, states.get(found.id)) for place, found in links.items()}


async def _sizes(
    db: AsyncSession, user_id: UUID, batch: Sequence[models.AgentOrderPhoto]
) -> dict[UUID, tuple[int, int]]:
    asset, small = models.Asset, models.Derivative
    own = (
        asset.id.in_([row.asset_id for row in batch]),
        belongs_to(asset.user_id, user_id),
    )
    # Older photos only have a size once somebody has opened them. Their largest
    # preview has the same shape.
    previews = await db.execute(
        select(asset.id, small.width, small.height)
        .join(small, small.asset_id == asset.id)
        .where(*own)
        .order_by(small.width)
    )
    photos = await db.execute(select(asset.id, asset.width, asset.height).where(*own))
    return {
        photo: (width, height)
        for photo, width, height in (*previews, *photos)
        if width and height
    }


async def _take(
    db: AsyncSession, turn: Turn, order: Order, numbers: Sequence[int] | None = None
) -> list[models.AgentOrderPhoto]:
    photo = models.AgentOrderPhoto
    query = select(photo).where(
        photo.order_id == order.id, photo.state.in_((State.WAITING, State.BEGUN))
    )
    if numbers is not None:
        query = query.where(photo.number.in_(numbers))
    limit = BATCH.get(order.action["kind"], 1)
    return list(await db.scalars(query.order_by(photo.number).limit(limit)))


def _save(
    storage: PosixStorage,
    row: models.AgentOrderPhoto,
    state: models.MetadataState,
    adjustments: Adjustments,
) -> State:
    # The groups in KEPT are named, or else they would stay.
    exact = {**dict.fromkeys(quick_fixes.KEPT), **adjustments}
    wanted = schemas.QuickFixAdjustments.model_validate(exact)
    if edit_images.missing(storage, row.asset_id, wanted):
        return State.REFUSED
    before = _quick_fix(state)
    edits = quick_fixes.merged_edits(state.edits, wanted)
    after = (edits or {}).get("quick_fix") or {}
    if after == before:
        return State.SAME
    state.edits = edits
    row.before, row.after = before, after
    return State.CHANGED


async def _work_on_batch(
    turn: Turn, api: Api, order: Order, progress: Callable[[], None]
) -> None:
    async with database.SessionLocal() as db:
        batch = await _take(db, turn, order)
        found = await _measure(db, api, turn.user_id, order.action, batch)
        numbers = [row.number for row in batch]
    turn.check()
    storage = PosixStorage.from_env()
    results: list[tuple[Place, State]] = []
    async with database.SessionLocal() as db:
        # Writing first takes the lock of SQLite. Nobody can change a photo between
        # reading and saving it.
        await db.execute(
            update(models.AgentOrder)
            .where(models.AgentOrder.id == order.id)
            .values(worked_at=datetime.now(timezone.utc))
        )
        batch = await _take(db, turn, order, numbers)
        links = await _links(db, turn.user_id, batch, lock=True)
        sizes = await _sizes(db, turn.user_id, batch)
        for row in batch:
            link, state = links.get((row.asset_id, row.project_id), (None, None))
            result = State.REFUSED
            measured = found.get(row.asset_id)
            if link is not None and measured and measured.get("no_scan"):
                result = State.NO_SCAN
            elif link is not None:
                if state is None:
                    state = new_state(link)
                    db.add(state)
                try:
                    wanted = _edited(order.action, _quick_fix(state), measured)
                    if wanted is not None:
                        size = sizes.get(row.asset_id)
                        wanted = _framed(order.action, _quick_fix(state), wanted, size)
                        result = _save(storage, row, state, wanted)
                except _Later:
                    continue
                except (ValidationError, ValueError, TypeError):
                    # One photo with unusual edits does not hold up the others.
                    logger.warning(
                        "order %s: photo %s stays",
                        order.id,
                        row.asset_id,
                        exc_info=True,
                    )
            row.state = result
            results.append(((str(row.asset_id), str(row.project_id)), result))
        await quick_fixes.edits_arrived(
            db, [row.asset_id for row in batch if row.state == State.CHANGED]
        )
        moved = order.numbers.copy()
        for _, result in results:
            order.move(State.WAITING, result)
        changed = [place for place, result in results if result == State.CHANGED]
        first = changed and not moved[State.CHANGED]
        if first:
            turn.can_undo(kind="order", order_id=str(order.id))
        fresh = turn.note_changed(changed)
        # Before the answer is saved, so that it has the same number.
        progress()
        turn_row = await db.get(models.AgentTurn, turn.id)
        if turn_row is not None:
            turn.write(turn_row)
        try:
            await db.commit()
        except BaseException:
            order.numbers = moved
            turn.forget_changed(fresh)
            if first:
                turn.undo.pop()
            raise


async def work_off(
    turn: Turn, api: Api, order: Order, progress: Callable[[], None]
) -> None:
    """Changes the photos that wait, batch by batch, until none is left."""
    failures = 0
    clock = asyncio.get_running_loop().time
    while order.left:
        turn.check()
        start, left = clock(), order.left
        try:
            await _work_on_batch(turn, api, order, progress)
        except Exception as exc:
            if _is_stop(exc):
                raise
            failures += 1
            logger.warning("order %s: a batch failed", order.id, exc_info=True)
            if failures == ATTEMPTS:
                raise
            await asyncio.sleep(failures)
            continue
        if order.left < left:
            failures = 0
        await asyncio.sleep(min(MAX_PAUSE, (clock() - start) * PAUSE_SHARE))


def _is_stop(exc: Exception) -> bool:
    return bool(getattr(exc, "is_stop", False))


# Orders that the tools carry out with the API


async def begin(turn: Turn, order: Order, limit: int) -> list[Place]:
    """The next photos, noted as begun in case the server ends before it is `note`d."""
    photo = models.AgentOrderPhoto
    async with database.SessionLocal() as db:
        rows = (
            await db.execute(
                select(photo.number, photo.asset_id, photo.project_id)
                .where(photo.order_id == order.id, photo.state == State.WAITING)
                .order_by(photo.number)
                .limit(limit)
            )
        ).all()
        if not rows:
            return []
        await db.execute(
            update(photo)
            .where(photo.order_id == order.id, photo.number.in_([r[0] for r in rows]))
            .values(state=State.BEGUN)
        )
        order.move(State.WAITING, State.BEGUN, len(rows))
        turn_row = await db.get(models.AgentTurn, turn.id)
        if turn_row is not None:
            turn.write(turn_row)
        await db.commit()
    return [(str(asset), project and str(project)) for _, asset, project in rows]


async def note(
    turn: Turn,
    order: Order,
    places: Sequence[Place],
    changed: Collection[str] | int,
    progress: Callable[[], None] = lambda: None,
) -> None:
    """What came of the photos that were begun, saved with the progress of the answer.

    changed: these photos, or how many if the API only says that.
    """
    photo = models.AgentOrderPhoto
    if isinstance(changed, int):
        changed = [name for name, _ in places[:changed]]
    changed = set(changed)
    done = [place for place in places if place[0] in changed]
    same = [place for place in places if place[0] not in changed]
    async with database.SessionLocal() as db:
        for state, part in ((State.CHANGED, done), (State.SAME, same)):
            await db.execute(
                update(photo)
                .where(
                    photo.order_id == order.id,
                    photo.state == State.BEGUN,
                    photo.asset_id.in_([UUID(name) for name, _ in part]),
                )
                .values(state=state)
            )
            order.move(State.BEGUN, state, len(part))
        turn.note_changed(done)
        progress()
        row = await db.get(models.AgentTurn, turn.id)
        if row is not None:
            turn.write(row)
        await db.commit()


async def begin_again(order: Order, *, nothing_done: bool = False) -> None:
    """Photos that were begun wait again, after an interruption or a refusal of the API.

    Doing something twice does no harm to most of them. Others, such as turning a photo,
    are left alone, unless it is known that nothing was done.
    """
    begun = order.numbers[State.BEGUN]
    if not begun:
        return
    once = order.action.get("once") and not nothing_done
    state = State.REFUSED if once else State.WAITING
    photo = models.AgentOrderPhoto
    async with database.SessionLocal() as db:
        await db.execute(
            update(photo)
            .where(photo.order_id == order.id, photo.state == State.BEGUN)
            .values(state=state)
        )
        await db.commit()
    order.move(State.BEGUN, state, begun)


# Taking back


async def end(order: Order) -> None:
    """Forgets the photos that still wait."""
    if not order.left:
        return
    photo = models.AgentOrderPhoto
    async with database.SessionLocal() as db:
        await db.execute(
            delete(photo).where(
                photo.order_id == order.id,
                photo.state.in_((State.WAITING, State.BEGUN)),
            )
        )
        await db.commit()
    order.numbers[State.WAITING] = order.numbers[State.BEGUN] = 0


async def take_back(user_id: UUID, order_id: UUID) -> int:
    """Gives the photos their earlier adjustments. Returns how many stay as they are,
    because somebody has changed them since.

    Each batch is saved with its progress, so a second try goes on after a restart.
    """
    photo = models.AgentOrderPhoto
    storage = PosixStorage.from_env()
    while True:
        async with database.SessionLocal() as db:
            owned = await db.execute(
                update(models.AgentOrder)
                .where(
                    models.AgentOrder.id == order_id,
                    models.AgentOrder.user_id == user_id,
                )
                .values(worked_at=datetime.now(timezone.utc))
            )
            if not owned.rowcount:
                return 0
            batch = list(
                await db.scalars(
                    select(photo)
                    .where(photo.order_id == order_id, photo.state == State.CHANGED)
                    .order_by(photo.number)
                    .limit(BATCH["values"])
                )
            )
            if not batch:
                kept = select(func.count()).where(
                    photo.order_id == order_id, photo.state == State.KEPT
                )
                return await db.scalar(kept) or 0
            links = await _links(db, user_id, batch, lock=True)
            for row in batch:
                link, state = links.get((row.asset_id, row.project_id), (None, None))
                row.state = State.KEPT
                if link is None or state is None:
                    continue
                if _quick_fix(state) != (row.after or {}):
                    continue
                if _lacks_files(storage, row.asset_id, row.before or {}):
                    continue
                edits = {
                    k: v for k, v in (state.edits or {}).items() if k != "quick_fix"
                }
                if row.before:
                    edits["quick_fix"] = row.before
                state.edits = edits or None
                row.state = State.UNDONE
            await db.commit()
        await asyncio.sleep(0.01)


def _lacks_files(storage: PosixStorage, asset_id: UUID, before: Adjustments) -> bool:
    try:
        wanted = schemas.QuickFixAdjustments.model_validate(before)
    except ValidationError:
        # Of an earlier version, and it was good enough until now.
        return False
    return bool(edit_images.missing(storage, asset_id, wanted))


async def record(
    turn: Turn, place: Place, before: Adjustments, after: Adjustments
) -> None:
    """A photo that a tool has developed by itself, so that it can be taken back."""
    order = await create(turn, {"kind": "single"}, {}, [place], agreed=True)
    photo = models.AgentOrderPhoto
    async with database.SessionLocal() as db:
        await db.execute(
            update(photo)
            .where(photo.order_id == order.id)
            .values(state=State.CHANGED, before=before, after=after)
        )
        order.move(State.WAITING, State.CHANGED)
        turn.note_changed([place])
        turn.can_undo(kind="order", order_id=str(order.id))
        row = await db.get(models.AgentTurn, turn.id)
        if row is not None:
            turn.write(row)
        await db.commit()


def groups(places: Iterable[Place]) -> dict[str | None, list[str]]:
    """Photos by their project."""
    ordered = sorted(places, key=lambda place: place[1] or "")
    return {
        project: [photo for photo, _ in own]
        for project, own in groupby(ordered, key=lambda place: place[1])
    }
