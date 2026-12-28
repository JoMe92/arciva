"""The colors of film grain, which do not suit a black and white photo."""

import re
from typing import Any

from .. import schemas

#: The endings of all profiles in services/camera_profiles.py without colors.
_WITHOUT_COLORS = re.compile(r"-(acros|monochrome|black-white|sepia)\b")


def _takes_colors(
    values: schemas.QuickFixAdjustments | schemas.LookStepAdjustments,
) -> bool:
    return bool(
        (values.blackWhite and values.blackWhite.enabled)
        or (values.color and values.color.saturation <= -1)
    )


def is_black_white(adjustments: schemas.QuickFixAdjustments) -> bool:
    """Whether these edits leave no colors, as `edits/blackWhite.ts` says it."""
    look, film = adjustments.look, adjustments.film
    return bool(
        _takes_colors(adjustments)
        or (look and look.strength >= 1 and _takes_colors(look.adjustments))
        or (film and (film.kind == "bw" or film.saturation <= 0))
        or (
            not adjustments.ownProfile
            and _WITHOUT_COLORS.search(adjustments.profile or "")
        )
    )


def take_colors(values: dict[str, Any]) -> None:
    """Makes the film grain in these edits gray, also that of their look."""
    in_look = (values.get("look") or {}).get("adjustments") or {}
    for grain in (values.get("grain"), in_look.get("grain")):
        if grain and grain.get("profile"):
            grain["color"] = 0.0
