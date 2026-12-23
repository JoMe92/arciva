"""Colors of cameras that are newer than the LibRaw in ``rawpy``.

The matrices lead from XYZ to the colors of the sensor. They are the values of LibRaw's
snapshot 202611, so entries can go as soon as a ``rawpy`` contains it.
"""

from __future__ import annotations

from typing import NamedTuple

Matrix = tuple[tuple[float, ...], ...]


class Camera(NamedTuple):
    maker: str
    model: str


UNKNOWN = Camera("", "")


def _matrix(*values: int) -> Matrix:
    rows = (values[:3], values[3:6], values[6:])
    return tuple(tuple(value / 10000 for value in row) for row in rows)


_X_T5 = _matrix(11809, -5358, -1141, -4248, 12164, 2343, -514, 1097, 5848)
_GFX100_II = _matrix(12806, -5779, -1110, -3546, 11507, 2318, -177, 996, 5715)
_EOS_C50 = _matrix(8309, -1786, -1095, -4851, 12736, 2353, -956, 1911, 5534)
_A7_V = _matrix(9089, -3577, -787, -3563, 11326, 2557, -114, 928, 5904)
_Z5_II = _matrix(13133, -5542, -1280, -4325, 12543, 1972, 34, 792, 7662)

_MEASURED = {
    Camera("FUJIFILM", "X-E5"): _X_T5,
    Camera("FUJIFILM", "GFX100RF"): _GFX100_II,
    Camera("CANON", "EOS C50"): _EOS_C50,
    Camera("CANON", "EOS R6 MARK III"): _EOS_C50,
    Camera("CANON", "EOS R50 V"): _matrix(
        9089, -1810, -1209, -4294, 12116, 2454, -498, 1862, 4923
    ),
    Camera("CANON", "POWERSHOT V1"): _matrix(
        12600, -4747, -2027, -6110, 15868, -29, 110, 479, 6011
    ),
    Camera("NIKON", "Z5_2"): _Z5_II,
    Camera("NIKON", "Z50_2"): _matrix(
        11640, -4829, -1079, -5107, 13006, 2325, -972, 1711, 7380
    ),
    Camera("NIKON", "ZR"): _matrix(
        11206, -4286, -941, -4879, 12847, 2251, -745, 1654, 7374
    ),
    Camera("SONY", "ILCE-7M5"): _A7_V,
    Camera("SONY", "ILCE-7RM6"): _matrix(
        11765, -5595, -1192, -3689, 11507, 2485, 51, 681, 5731
    ),
}

#: A recent camera of each maker, for those that nobody has measured yet.
_SIMILAR = {"FUJIFILM": _X_T5, "CANON": _EOS_C50, "NIKON": _Z5_II, "SONY": _A7_V}


def camera(maker: str, model: str) -> Camera:
    """From the names in the file, such as "NIKON CORPORATION" and "NIKON Z5_2"."""
    maker = (maker.strip("\0 ").upper().split() or [""])[0]
    model = model.strip("\0 ").upper().removeprefix(f"{maker} ")
    return Camera(maker, model)


def measured(of: Camera) -> Matrix | None:
    return _MEASURED.get(of)


def similar(to: Camera) -> Matrix:
    """Not right, but much closer than no matrix at all."""
    if to.maker == "FUJIFILM" and to.model.startswith("GFX"):
        return _GFX100_II
    return _SIMILAR.get(to.maker, _Z5_II)
