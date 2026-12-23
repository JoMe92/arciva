"""The looks of the cameras, and what is known about those without sample photos."""

from __future__ import annotations

import numpy as np

import model
from fit import MIDDLE
from model import GRAY_SHOWN, STOPS

# Hues in OkLCh, in degrees.
RED, SKIN, YELLOW, GREEN, CYAN, BLUE, MAGENTA = 29, 58, 108, 142, 195, 258, 328

#: Shown in this order. `maker/look`: name, description. Those without samples follow
#: the words of the makers about them, see `derived`.
LOOKS = {
    "fujifilm": {
        "provia": ("PROVIA / Standard", "Balanced, for everything"),
        "velvia": ("Velvia / Vivid", "Strong colors, for landscapes"),
        "astia": ("ASTIA / Soft", "Soft tones, lively colors"),
        "classic-chrome": ("Classic Chrome", "Muted colors, firm shadows"),
        "reala-ace": ("REALA ACE", "True colors, crisp tones"),
        "pro-neg-hi": ("PRO Neg. Hi", "Portraits with some contrast"),
        "pro-neg-std": ("PRO Neg. Std", "Portraits with soft tones"),
        "classic-neg": (
            "Classic Neg.",
            "Hard tones, like a print from color negative film",
        ),
        "nostalgic-neg": ("Nostalgic Neg.", "Amber highlights, rich shadows"),
        "eterna": ("ETERNA / Cinema", "Soft colors, flat like a movie"),
        "eterna-bleach-bypass": ("ETERNA Bleach Bypass", "Pale colors, high contrast"),
        "forte-chrome": ("FORTE CHROME", "Very strong colors and contrast"),
        "acros": ("ACROS", "Black and white with rich detail"),
        "acros-ye": ("ACROS + Ye", "Slightly darker skies"),
        "acros-r": ("ACROS + R", "Dark skies, more contrast"),
        "acros-g": ("ACROS + G", "Pleasant skin"),
        "monochrome": ("Monochrome", "Plain black and white"),
        "monochrome-ye": ("Monochrome + Ye", "Slightly darker skies"),
        "monochrome-r": ("Monochrome + R", "Dark skies, more contrast"),
        "monochrome-g": ("Monochrome + G", "Pleasant skin"),
        "sepia": ("Sepia", "Brown toned"),
    },
    "sony": {
        "standard": ("Standard (ST)", "Balanced, for everything"),
        "portrait": ("Portrait (PT)", "Soft skin"),
        "neutral": ("Neutral (NT)", "Restrained, for editing"),
        "vivid": ("Vivid (VV)", "Strong colors and contrast"),
        "vivid-2": ("Vivid 2 (VV2)", "Bright and lively"),
        "film": ("Film (FL)", "Moody, with calm greens and skies"),
        "instant": ("Instant (IN)", "Matte, with less contrast"),
        "soft-high-key": ("Soft High-key (SH)", "Bright, airy and soft"),
        "black-white": ("Black & White (BW)", "Plain black and white"),
        "sepia": ("Sepia (SE)", "Brown toned"),
        "landscape": ("Landscape", "Strong blues and greens"),
        "sunset": ("Sunset", "Glowing reds and oranges"),
        "clear": ("Clear", "Clean highlights"),
        "deep": ("Deep", "Dark and dense"),
        "light": ("Light", "Bright and simple"),
        "night": ("Night Scene", "Less contrast in the dark"),
        "autumn": ("Autumn Leaves", "Strong reds and yellows"),
    },
    "canon": {
        "standard": ("Standard", "Crisp, for everything"),
        "portrait": ("Portrait", "Smooth, rosy skin"),
        "landscape": ("Landscape", "Strong blues and greens"),
        "fine-detail": ("Fine Detail", "Gentle contrast, fine structures"),
        "neutral": ("Neutral", "Restrained, for editing"),
        "faithful": ("Faithful", "Colors as measured in daylight"),
        "monochrome": ("Monochrome", "Plain black and white"),
    },
    "nikon": {
        "standard": ("Standard", "Balanced, for everything"),
        "neutral": ("Neutral", "Restrained, for editing"),
        "vivid": ("Vivid", "Strong colors and contrast"),
        "monochrome": ("Monochrome", "Plain black and white"),
        "portrait": ("Portrait", "Natural, smooth skin"),
        "landscape": ("Landscape", "Lively blues and greens"),
        "flat": ("Flat", "Very little contrast, for editing"),
        "rich-tone-portrait": ("Rich Tone Portrait", "Portraits with more color"),
        "deep-tone-monochrome": ("Deep Tone Monochrome", "Dark black and white"),
        "flat-monochrome": ("Flat Monochrome", "Soft black and white"),
    },
}


def around(*parts):
    """Waves for `(hue in degrees, value)`, with bells of 35 degrees."""
    hue = np.radians(np.arange(0, 360, 5))
    wanted = np.zeros_like(hue)
    for center, value in parts:
        far = np.angle(np.exp(1j * (hue - np.radians(center))))
        wanted += value * np.exp(-0.5 * (far / np.radians(35)) ** 2)
    return np.linalg.lstsq(model.waves(hue), wanted, rcond=None)[0]


def change(
    base,
    contrast=1.0,
    saturation=1.0,
    colors=(),
    hues=(),
    lights=(),
    toning=None,
    shadows=0.0,
    highlights=0.0,
    mix=None,
):
    """`base` with other contrast and saturation (factors), chroma (logarithmic), hue
    (degrees) and lightness for some hues. `shadows` and `highlights` lift."""
    new = {k: np.array(v, float) for k, v in base.items() if v is not None}
    curve = new["curve"]
    # The contrast changes how far apart the stops are, so the ends stay.
    curve = model.curve(curve, model.GRAY * 2.0 ** (STOPS * contrast))
    t = curve / GRAY_SHOWN
    curve = np.where(
        STOPS < 0,
        curve + shadows * (1 - t) * np.exp(-(((STOPS + 4) / 3.5) ** 2)),
        curve,
    )
    u = (curve - GRAY_SHOWN) / (1 - GRAY_SHOWN)
    curve = np.where(STOPS > 0, curve + highlights * 4 * u * (1 - u), curve)
    curve = np.maximum.accumulate(np.clip(curve, 0, 1))
    curve[MIDDLE] = GRAY_SHOWN
    new["curve"] = curve
    if toning is not None:
        new["toning"] = np.array(toning, float)
    if mix is not None:
        for name in ("matrix", "chroma", "chroma_tilt", "hue", "hue_tilt", "light"):
            new.pop(name, None)
        new["mix"] = np.array(mix, float)
        new.setdefault("toning", np.zeros(6))
        if toning is None:
            new["toning"] = np.zeros(6)
        return new
    new["chroma"] = new["chroma"] + around(*colors)
    new["chroma"][0] += np.log(saturation)
    new["hue"] = new["hue"] + np.radians(1) * around(*hues)
    new["light"] = new["light"] + around(*lights)
    return new


BROWN = [0.009, 0.013, 0.008, 0.018, 0.028, 0.018]
LUMA, YE, R, G = (
    (0.25, 0.66, 0.09),
    (0.36, 0.62, 0.02),
    (0.72, 0.28, 0.0),
    (0.12, 0.84, 0.04),
)


def derived(have):
    """Looks from what their makers say, made of those that many photos show.

    They stand for looks without photos, and are the first guess for those with a few.
    """
    fuji, sony, canon, nikon = (
        have.get(m, {}) for m in ("fujifilm", "sony", "canon", "nikon")
    )
    provia, velvia = fuji["provia"], fuji["velvia"]
    acros = dict(base=provia, contrast=1.08, shadows=-0.012)
    st, vv = sony["standard"], sony["vivid"]
    return {
        "fujifilm": {
            # "Soft": quiet contrast with lively colors
            "astia": change(provia, 0.93, 1.04, highlights=0.01),
            # "Presents a subdued palette with a slightly harder tone"
            "classic-chrome": change(
                provia, 1.06, 0.78, colors=[(BLUE, -0.1), (GREEN, -0.1)]
            ),
            # "Soft color and rich shadow tone suitable for film look movie"
            "eterna": change(provia, 0.78, 0.7),
            # "Faithful color reproduction with hard tonality"
            "reala-ace": change(provia, 1.1, 0.93, highlights=-0.01),
            # "Portrait with slightly enhanced contrast"
            "pro-neg-hi": change(provia, 0.98, 0.84, colors=[(RED, -0.05)]),
            # "Portrait with soft gradations and skin tones"
            "pro-neg-std": change(
                provia, 0.84, 0.8, colors=[(RED, -0.05)], highlights=-0.01
            ),
            # "Enhanced color with hard tonality to increase image depth"
            "classic-neg": change(
                provia,
                1.16,
                0.86,
                colors=[(RED, 0.12), (GREEN, -0.22), (BLUE, -0.2), (YELLOW, -0.1)],
                hues=[(GREEN, 9), (BLUE, -12), (YELLOW, -5), (RED, 4)],
                lights=[(GREEN, -0.12), (BLUE, -0.1), (RED, -0.06)],
                toning=[-0.006, -0.002, 0.004, -0.004, 0.0, 0.004],
            ),
            # "Amber tinted highlights and rich shadow tone for printed photo look"
            "nostalgic-neg": change(
                provia,
                0.95,
                0.95,
                colors=[(SKIN, 0.12), (BLUE, -0.25), (GREEN, -0.12)],
                hues=[(BLUE, -10), (GREEN, -7)],
                toning=[0.0, 0.0015, 0.004, 0.0015, 0.006, 0.016],
                highlights=-0.015,
            ),
            # "Unique color with low saturation and high contrast"
            "eterna-bleach-bypass": change(provia, 1.3, 0.42, highlights=-0.01),
            # "Beautiful color for deep emotion", said to surpass Velvia
            "forte-chrome": change(velvia, 1.12, 1.14),
            "acros": change(**acros, mix=LUMA),
            "acros-ye": change(**{**acros, "contrast": 1.12}, mix=YE),
            "acros-r": change(**{**acros, "contrast": 1.18}, mix=R),
            "acros-g": change(**acros, mix=G),
            "monochrome": change(provia, mix=LUMA),
            "monochrome-ye": change(provia, 1.04, mix=YE),
            "monochrome-r": change(provia, 1.1, mix=R),
            "monochrome-g": change(provia, mix=G),
            "sepia": change(provia, mix=LUMA, toning=BROWN),
        },
        "sony": {
            "neutral": change(st, 0.9, 0.85),
            "portrait": change(st, 0.95, 0.97, lights=[(SKIN, 0.02)]),
            "vivid-2": change(vv, 0.95, 1.02, highlights=0.02, shadows=0.015),
            "film": change(
                st,
                1.12,
                0.86,
                colors=[(GREEN, -0.2), (CYAN, -0.05)],
                hues=[(BLUE, -9), (GREEN, 5)],
                highlights=-0.02,
                toning=[-0.004, -0.001, 0.001, -0.003, 0.001, 0.005],
            ),
            "instant": change(st, 0.8, 0.82, shadows=0.05, highlights=-0.03),
            "soft-high-key": change(st, 0.82, 0.95, shadows=0.04, highlights=0.05),
            "black-white": change(st, mix=LUMA),
            "sepia": change(st, mix=LUMA, toning=BROWN),
            "landscape": change(st, 1.1, 1.12, colors=[(BLUE, 0.1), (GREEN, 0.1)]),
            "sunset": change(
                st,
                1.04,
                1.08,
                colors=[(RED, 0.15), (SKIN, 0.18)],
                toning=[0.002, 0.004, 0.005, 0.001, 0.004, 0.008],
            ),
            "clear": change(st, 1.05, 1.02, highlights=0.02),
            "deep": change(st, 1.12, 1.06, highlights=-0.03, shadows=-0.02),
            "light": change(st, 0.92, 0.97, highlights=0.03, shadows=0.02),
            "night": change(st, 0.86, 0.94),
            "autumn": change(
                st, 1.06, 1.06, colors=[(RED, 0.18), (SKIN, 0.18), (YELLOW, 0.15)]
            ),
        },
        "canon": {
            "fine-detail": change(canon["standard"], 0.94, 0.97),
            "portrait": change(
                canon["standard"], 0.94, 1.0, hues=[(SKIN, -4)], lights=[(SKIN, 0.03)]
            ),
            "landscape": change(
                canon["standard"], 1.08, 1.1, colors=[(BLUE, 0.1), (GREEN, 0.12)]
            ),
            "faithful": change(canon["standard"], 0.85, 0.85),
            "neutral": change(canon["standard"], 0.82, 0.84),
            "monochrome": change(canon["standard"], mix=LUMA),
        },
        "nikon": {
            "neutral": change(nikon["standard"], 0.88, 0.85),
            "flat": change(nikon["standard"], 0.72, 0.8, shadows=0.03),
            "portrait": change(nikon["standard"], 0.95, 0.97, lights=[(SKIN, 0.02)]),
            "landscape": change(
                nikon["standard"], 1.06, 1.12, colors=[(BLUE, 0.08), (GREEN, 0.08)]
            ),
            "monochrome": change(nikon["standard"], mix=LUMA),
            "rich-tone-portrait": change(
                nikon.get("portrait", nikon["standard"]), 1.03, 1.1
            ),
            "deep-tone-monochrome": change(
                nikon["standard"], 1.14, mix=(0.5, 0.46, 0.04), highlights=-0.03
            ),
            "flat-monochrome": change(nikon.get("flat", nikon["standard"]), mix=LUMA),
            "vivid": change(nikon["standard"], 1.08, 1.18),
        },
    }
