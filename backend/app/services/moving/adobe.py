"""Edits of Lightroom and Camera Raw, and what comes closest to them in Arciva.

Both programs develop photos in their own way, so the numbers are estimates. The names
are those of the namespace "crs" in XMP, which catalogs use as well.
"""

from __future__ import annotations

import re
from typing import Any, Mapping

from .edits import PhotoFacts, crop_to_rect, curve_through, tidy
from .light import balance_change, light_of
from .record import number

COLORS = ("Red", "Orange", "Yellow", "Green", "Aqua", "Blue", "Purple", "Magenta")
_GRADING = {
    "ColorGradeShadowLum",
    "ColorGradeMidtoneHue",
    "ColorGradeMidtoneSat",
    "ColorGradeMidtoneLum",
    "ColorGradeHighlightLum",
    "ColorGradeGlobalHue",
    "ColorGradeGlobalSat",
    "ColorGradeGlobalLum",
    "ColorGradeBlending",
}
_NUMBERS = {
    "Exposure2012",
    "Contrast2012",
    "Highlights2012",
    "Shadows2012",
    "Whites2012",
    "Blacks2012",
    "Clarity2012",
    # Before 2012.
    "Exposure",
    "Contrast",
    "Brightness",
    "HighlightRecovery",
    "FillLight",
    "Clarity",
    "Texture",
    "Dehaze",
    "Vibrance",
    "Saturation",
    "Temperature",
    "Tint",
    "IncrementalTemperature",
    "IncrementalTint",
    "ParametricShadows",
    "ParametricDarks",
    "ParametricLights",
    "ParametricHighlights",
    "SplitToningShadowHue",
    "SplitToningShadowSaturation",
    "SplitToningHighlightHue",
    "SplitToningHighlightSaturation",
    "SplitToningBalance",
    "Sharpness",
    "SharpenRadius",
    "SharpenEdgeMasking",
    "DefringePurpleAmount",
    "DefringeGreenAmount",
    "LuminanceSmoothing",
    "ColorNoiseReduction",
    "GrainAmount",
    "GrainSize",
    "PostCropVignetteAmount",
    "PostCropVignetteMidpoint",
    "PostCropVignetteFeather",
    "PostCropVignetteRoundness",
    *_GRADING,
    *(f"GrayMixer{color}" for color in COLORS),
    *(
        f"{kind}Adjustment{color}"
        for kind in ("Hue", "Saturation", "Luminance")
        for color in COLORS
    ),
}
_CROP = ("CropLeft", "CropTop", "CropRight", "CropBottom", "CropAngle")
_CURVES = {
    f"ToneCurvePV2012{suffix}": channel
    for suffix, channel in (
        ("", "master"),
        ("Red", "red"),
        ("Green", "green"),
        ("Blue", "blue"),
    )
}
_TEXTS = {"WhiteBalance", "CameraProfile"}
_FLAGS = {"ConvertToGrayscale", "HasCrop"}
#: What Lightroom does to every RAW photo, or the start of a slider.
_DEFAULTS = {
    "CropLeft": 0,
    "CropTop": 0,
    "CropRight": 1,
    "CropBottom": 1,
    "SharpenRadius": 1,
    "GrainSize": 25,
    "ColorGradeBlending": 50,
    "PostCropVignetteMidpoint": 50,
    "PostCropVignetteFeather": 50,
}
#: Alone, they change nothing.
_DETAILS = {
    # Lightroom notes a mix for photos in colour, too.
    *(f"GrayMixer{color}" for color in COLORS),
    "ColorGradeMidtoneHue",
    "ColorGradeGlobalHue",
    "ColorGradeBlending",
    "SharpenEdgeMasking",
    "SharpenRadius",
    "GrainSize",
    "PostCropVignetteMidpoint",
    "PostCropVignetteFeather",
    "PostCropVignetteRoundness",
    "SplitToningShadowHue",
    "SplitToningHighlightHue",
    "SplitToningBalance",
    "WhiteBalance",
    "HasCrop",
}
_RAW_DEFAULTS = {"Sharpness": (25, 40), "ColorNoiseReduction": (25,)}
_LEFT = {
    "masks": (
        "MaskGroupBasedCorrections",
        "GradientBasedCorrections",
        "CircularGradientBasedCorrections",
        "PaintBasedCorrections",
    ),
    "retouching": ("RetouchAreas", "RetouchInfo", "RedEyeInfo"),
}
_PERSPECTIVE = ("PerspectiveVertical", "PerspectiveHorizontal", "PerspectiveUpright")


def _flag(value: Any) -> bool:
    return value is True or str(value).strip().lower() in ("true", "1", "1.0")


def _curve(value: Any) -> list[float]:
    """Points as x, y, x, y… from 0 to 255. XMP has a text for each point."""
    if isinstance(value, Mapping):
        value = list(value.values())
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return []
    values = [
        number(part)
        for entry in value[:200]
        for part in (entry.split(",") if isinstance(entry, str) else [entry])
    ]
    if None in values or len(values) % 2 or len(values) < 4:
        return []
    points = [min(max(entry, 0), 255) for entry in values if entry is not None]
    xs = points[::2]
    return points if xs == sorted(xs) else []


def used_settings(settings: Mapping[str, Any]) -> dict[str, Any]:
    """Only what Arciva can use and what differs from an untouched photo."""
    if _flag(settings.get("AlreadyApplied")):
        # An exported photo, which looks like this without them.
        return {}
    used: dict[str, Any] = {}
    for name in _NUMBERS | set(_CROP):
        value = number(settings.get(name))
        if value is not None and value != _DEFAULTS.get(name, 0):
            used[name] = value
    for name in _TEXTS:
        value = settings.get(name)
        if isinstance(value, str) and value and value != "As Shot":
            used[name] = value[:200]
    for name in _FLAGS:
        if _flag(settings.get(name)):
            used[name] = True
    if "HasCrop" not in used and "HasCrop" in settings:
        for name in _CROP:
            used.pop(name, None)
    for name in _CURVES:
        points = _curve(settings.get(name))
        if points and points != [0, 0, 255, 255]:
            used[name] = points
    if "WhiteBalance" not in used:
        # What the camera chose, noted by Lightroom.
        used.pop("Temperature", None)
        used.pop("Tint", None)
    if str(used.get("CameraProfile", "")).startswith(("Adobe", "Embedded")):
        del used["CameraProfile"]
    process = number(settings.get("ProcessVersion"))
    if process is not None and process < 6:
        # The sliders of that time start at other numbers.
        if used.get("Brightness") == 50:
            del used["Brightness"]
        if used.get("Contrast") == 25:
            del used["Contrast"]
    else:
        for name in ("Brightness", "Contrast", "HighlightRecovery", "FillLight"):
            used.pop(name, None)
    return used if is_edited(used) else {}


def is_edited(used: Mapping[str, Any]) -> bool:
    return any(
        name not in _DETAILS and value not in _RAW_DEFAULTS.get(name, ())
        for name, value in used.items()
    )


def left_behind(settings: Mapping[str, Any]) -> list[str]:
    """What cannot be carried over from these settings."""
    if _flag(settings.get("AlreadyApplied")):
        return []
    left = [kind for kind, names in _LEFT.items() if any(map(settings.get, names))]
    if any(number(settings.get(name)) for name in _PERSPECTIVE):
        left.append("perspective")
    if (number(settings.get("Dehaze")) or 0) < 0:
        left.append("negative_dehaze")
    return left


def to_adjustments(
    settings: Mapping[str, Any], photo: PhotoFacts
) -> dict[str, Any] | None:
    """The adjustments for the photo as it is stored in its file, before any turn."""

    def get(*names: str) -> float:
        """The first of the settings that is there, 1 for the end of its slider."""
        for name in names:
            if (value := number(settings.get(name))) is not None:
                return min(max(value / 100, -1.5), 1.5)
        return 0.0

    result: dict[str, Any] = {}
    stops = number(settings.get("Exposure2012", settings.get("Exposure"))) or 0
    stops += 0.8 * get("Brightness")
    highlights = get("Highlights2012") or -get("HighlightRecovery")
    shadows = get("Shadows2012") or get("FillLight")
    contrast = get("Contrast2012") or get("Contrast")
    result["exposure"] = {
        # Lightroom changes light, Arciva the values for the screen.
        "exposure": stops / 2.2,
        "contrast": 1 + 0.4 * contrast,
        "highlights": 0.35 * highlights,
        "shadows": 0.3 * shadows,
        "whites": 0.5 * get("Whites2012"),
        "blacks": 0.3 * get("Blacks2012"),
    }

    temperature = 0.6 * get("IncrementalTemperature")
    tint = 0.6 * get("IncrementalTint")
    kelvin = number(settings.get("Temperature"))
    if kelvin and photo.light is not None:
        wanted = light_of(kelvin, number(settings.get("Tint")) or 0)
        temperature, tint = balance_change(photo.light, wanted)
    gray = _flag(settings.get("ConvertToGrayscale"))
    if gray:
        result["blackWhite"] = {
            color.lower(): 0.5 * get(f"GrayMixer{color}") for color in COLORS
        }
    saturation = get("Saturation")
    result["color"] = {
        "temperature": temperature,
        "tint": tint,
        # Without effect in black and white there, but not here.
        "saturation": 0 if gray else saturation if saturation < 0 else 0.6 * saturation,
        "vibrance": 0 if gray else get("Vibrance"),
    }

    result["hsl"] = {
        color.lower(): {
            "hue": get(f"HueAdjustment{color}"),
            "saturation": value if value < 0 else 0.4 * value,
            "luminance": 0.25 * get(f"LuminanceAdjustment{color}"),
        }
        for color in (() if gray else COLORS)
        for value in [get(f"SaturationAdjustment{color}")]
    }
    result["splitToning"] = {
        "shadowHue": number(settings.get("SplitToningShadowHue")) or 0,
        "shadowSat": 0.5 * get("SplitToningShadowSaturation"),
        "highlightHue": number(settings.get("SplitToningHighlightHue")) or 0,
        "highlightSat": 0.5 * get("SplitToningHighlightSaturation"),
        "balance": -get("SplitToningBalance"),
    }

    if any(name in settings for name in _GRADING - {"ColorGradeBlending"}):
        # Split toning became a part of it.
        toning = result.pop("splitToning")

        def wheel(name: str) -> dict[str, float]:
            return {
                "hue": number(settings.get(f"ColorGrade{name}Hue")) or 0,
                "saturation": 0.5 * get(f"ColorGrade{name}Sat"),
                "luminance": 0.5 * get(f"ColorGrade{name}Lum"),
            }

        result["colorGrading"] = {
            "shadows": wheel("Shadow")
            | {"hue": toning["shadowHue"], "saturation": toning["shadowSat"]},
            "midtones": wheel("Midtone"),
            "highlights": wheel("Highlight")
            | {"hue": toning["highlightHue"], "saturation": toning["highlightSat"]},
            "global": wheel("Global"),
            "blending": (number(settings.get("ColorGradeBlending", 50)) or 0) / 100,
            "balance": toning["balance"],
        }

    curves = {
        channel: curve_through(settings.get(name) or [])
        for name, channel in _CURVES.items()
    }
    curves["master"] = curve_through(
        settings.get("ToneCurvePV2012") or [],
        bumps=[
            0.12 * get(f"Parametric{part}")
            for part in ("Shadows", "Darks", "Lights", "Highlights")
        ],
    )
    result["curves"] = {
        channel: {"points": points} for channel, points in curves.items() if points
    }

    def beyond(name: str) -> float:
        """How much more than what Lightroom does to every photo."""
        usual = max(_RAW_DEFAULTS[name]) if photo.is_raw else 0
        return max((number(settings.get(name)) or 0) - usual, 0) / 100

    result["sharpen"] = {
        "amount": 0.6 * beyond("Sharpness"),
        "radius": number(settings.get("SharpenRadius")) or 1.0,
        "masking": max(get("SharpenEdgeMasking"), 0),
    }
    result["denoise"] = {
        "luminance": max(get("LuminanceSmoothing"), 0),
        "color": beyond("ColorNoiseReduction"),
    }
    result["clarity"] = {"amount": get("Clarity2012", "Clarity")}
    result["texture"] = {"amount": get("Texture")}
    result["defringe"] = {
        # These sliders end at 20.
        "purple": 5 * get("DefringePurpleAmount"),
        "green": 5 * get("DefringeGreenAmount"),
    }
    result["dehaze"] = {"amount": max(get("Dehaze"), 0)}
    size = number(settings.get("GrainSize")) or 25
    result["grain"] = {
        "amount": max(get("GrainAmount"), 0),
        "size": "fine" if size < 20 else "medium" if size < 50 else "coarse",
    }

    def part(name: str) -> float:
        return min(max((number(settings.get(name, 50)) or 0) / 100, 0), 1)

    result["vignette"] = {
        "amount": get("PostCropVignetteAmount"),
        "midpoint": part("PostCropVignetteMidpoint"),
        "feather": part("PostCropVignetteFeather"),
        "roundness": min(max(-get("PostCropVignetteRoundness"), 0), 1),
    }
    result["crop"] = _crop(settings, photo)
    if photo.is_raw and (name := settings.get("CameraProfile")):
        result["profile"] = photo.profile_named(re.sub(r"^Camera ", "", str(name)))
    return tidy(result)


def _crop(settings: Mapping[str, Any], photo: PhotoFacts) -> dict[str, Any] | None:
    left, top, right, bottom, angle = (
        number(settings.get(name, _DEFAULTS.get(name, 0))) or 0 for name in _CROP
    )
    if (left, top, right, bottom, angle) == (0, 0, 1, 1, 0):
        return None
    width, height = photo.stored_size
    # The corners of the turned frame, on the photo as it is.
    return crop_to_rect(
        ((left + right) / 2 * width, (top + bottom) / 2 * height),
        ((right - left) * width, (bottom - top) * height),
        angle,
        photo.stored_size,
        diagonal=True,
    )
