"""Color charts in photos, and what is made of them: calibrations and film profiles."""

from __future__ import annotations

import json
import logging
import statistics
from pathlib import Path
from typing import Any, NamedTuple

import arciva_imaging

from .. import models, schemas
from ..adapters import raw_colors
from ..decoding.raw import RawDecoder
from . import camera_profiles

logger = logging.getLogger("arciva.color_profiles")


class Source(NamedTuple):
    """The file in which a chart is looked for."""

    path: Path
    is_raw: bool
    #: How often the photo was turned clockwise since it was imported.
    turn: int
    camera: str | None


def _turned(x: float, y: float, turn: int) -> tuple[float, float]:
    """Where a place is after `turn` quarters clockwise."""
    for _ in range(turn % 4):
        x, y = 1 - y, x
    return x, y


def read_chart(source: Source, wanted: schemas.ColorChartIn) -> schemas.ColorChartOut:
    """Finds and reads the chart. Takes some seconds, depending on the size of the photo.

    Raises RawPyAdapterError, ValueError or OSError if the photo cannot be read.
    """
    # The files are not turned, but the user sees the photo as it is turned.
    corners = wanted.corners and [_turned(*c, -source.turn) for c in wanted.corners]
    options = json.dumps(
        {"edition": wanted.edition, "corners": corners, "closer": wanted.closer}
    )
    light: raw_colors.Light | None = None
    from_sensor = source.is_raw and wanted.role == "camera"
    if from_sensor:
        text, light = RawDecoder().chart(source.path, options)
    else:
        file: str | bytes = str(source.path)
        if source.is_raw:
            # A negative only uses a small part of the range.
            profile = camera_profiles.STANDARD
            file = RawDecoder().develop(source.path, bool(wanted.film), profile)
        film = wanted.film and json.dumps(
            {"film": wanted.film.model_dump(mode="json", exclude_none=True)}
        )
        text = arciva_imaging.picture_chart(file, options, film)
    answer = json.loads(text)
    found = answer["corners"]
    result = schemas.ColorChartOut(
        miss=answer["miss"],
        corners=found and [_turned(*c, source.turn) for c in found],
        reading=_reading(answer) if answer["reading"] else None,
        raw=from_sensor,
        camera=source.camera,
    )
    if light:
        white = answer["reading"] and answer["reading"]["calibration"]["white"]
        neutral = raw_colors.neutral_of(light, white) if white else None
        result.neutral = neutral and tuple(neutral)
        result.kelvin = raw_colors.kelvin(light, neutral)
        result.from_xyz = light.from_xyz and [tuple(row) for row in light.from_xyz]
        result.to_rec2020 = [tuple(row) for row in light.to_rec2020]
    return result


def _reading(answer: dict[str, Any]) -> schemas.ChartReading:
    reading = answer["reading"]
    calibration = reading["calibration"]
    return schemas.ChartReading(
        colors=[patch["color"] for patch in reading["patches"]],
        calibrated=calibration["colors"],
        used=reading["used"],
        warnings=reading["warnings"],
        shown_wanted=answer["wanted"],
        shown_measured=answer["measured"],
        shown_calibrated=answer["calibrated"],
        **{
            name: calibration[name]
            for name in ("matrix", "differences", "average", "worst", "before")
        },
    )


def fit_film(wanted: schemas.FilmFitIn) -> schemas.FilmFitOut:
    """The profile that turns what the camera saw into the film.

    Raises ValueError with a message for the user.
    """
    charts = [c for c in wanted.charts if c.camera and c.picture]
    if not charts:
        raise ValueError("At least one pair of charts is needed.")
    options = {
        "charts": [
            {
                "camera": chart.camera,
                "picture": chart.picture,
                "used": [
                    a and b for a, b in zip(chart.camera_used, chart.picture_used)
                ],
            }
            for chart in charts
        ],
        "color": wanted.color,
    }
    text = arciva_imaging.film_profile(json.dumps(options))
    if text is None:
        raise ValueError("Too few patches of these charts can be used.")
    fitted = json.loads(text)
    return schemas.FilmFitOut(
        exposure=statistics.median(fitted["exposures"]),
        **{
            name: fitted[name]
            for name in schemas.FilmFitOut.model_fields
            if name != "exposure"
        },
    )


def film_table(film: schemas.FilmDocument, size: int, footage: bool = False) -> bytes:
    """The lookup table of a finished film profile, for pictures or for footage."""
    if film.look is None:
        raise ValueError("This profile is not finished yet.")
    look = film.look.model_dump_json(exclude_none=True)
    if film.source == "picture":
        return arciva_imaging.profile_table(look, "direct", size, film.exposure)
    # Finished pictures already are as bright as they should be.
    kind = "acescct" if footage else "picture"
    return arciva_imaging.profile_table(look, kind, size)


def camera_file(profile: models.ColorProfile) -> bytes:
    """A calibration as a DNG camera profile (.dcp) for other programs."""
    calibration = schemas.CalibrationDocument.model_validate(profile.document)
    if not calibration.from_xyz or not calibration.to_rec2020:
        raise ValueError("The colors of this camera are not known well enough.")
    return arciva_imaging.camera_file(
        profile.name,
        profile.camera or "Camera",
        calibration.from_xyz,
        calibration.to_rec2020,
        [(light.kelvin, light.matrix) for light in calibration.lights],
    )
