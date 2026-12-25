"""Loads the photos that the model learns from. All of them are CC0.

    python fetch.py FOLDER

Panoramas from https://polyhaven.com, mostly with a lot of sky, and photos of all kinds
from Wikimedia Commons, so that the model also sees birds, faces, stars and text.
"""

from __future__ import annotations

import io
import random
import sys
import time
from pathlib import Path

import httpx
from PIL import Image

PANORAMAS = "https://api.polyhaven.com"
COMMONS = "https://commons.wikimedia.org/w/api.php"
#: The license of a file on Commons, as Wikidata names it.
CC0 = "haswbstatement:P275=Q6938433"
SUBJECTS = (
    "bird flying",
    "flock of birds sky",
    "portrait person",
    "sea horizon",
    "snow landscape",
    "airplane sky",
    "facade windows",
    "flower macro",
    "moon night",
    "night city lights",
    "concrete wall",
    "dog",
    "food",
    "beach",
    "cat",
    "street people",
    "stars sky",
    "balloons",
    "insect",
    "document sign text",
)

Image.MAX_IMAGE_PIXELS = None
client = httpx.Client(
    headers={"User-Agent": "dust-research/1.0"}, timeout=120, follow_redirects=True
)


def load(url: str) -> bytes | None:
    for attempt in range(4):
        response = client.get(url)
        if response.status_code == 200:
            return response.content
        # Commons asks for patience.
        time.sleep(25 * (attempt + 1))
    print("not loaded:", url)
    return None


def panoramas(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    known = client.get(f"{PANORAMAS}/assets?t=hdris").json()
    outside = [name for name, each in known.items() if "outdoor" in each["categories"]]
    inside = [
        name
        for name, each in known.items()
        if "indoor" in each["categories"] and "studio" not in each["categories"]
    ]
    random.seed(1)
    for name in random.sample(outside, 150) + random.sample(inside, 30):
        target = folder / f"{name}.jpg"
        if target.exists():
            continue
        files = client.get(f"{PANORAMAS}/files/{name}").json()
        data = load(files["tonemapped"]["url"])
        if not data:
            continue
        image = Image.open(io.BytesIO(data))
        image.draft("RGB", (8192, 4096))
        image = image.convert("RGB")
        if image.width > 12000:
            image = image.resize((10000, 5000), Image.Resampling.LANCZOS)
        # Top and bottom are distorted.
        width, height = image.size
        image = image.crop((0, int(height * 0.12), width, int(height * 0.72)))
        image.save(target, quality=95)


def commons(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for subject in SUBJECTS:
        query = {
            "action": "query",
            "format": "json",
            "generator": "search",
            "gsrnamespace": 6,
            "gsrsearch": f"{subject} filetype:bitmap {CC0}",
            "gsrlimit": 30,
            "prop": "imageinfo",
            "iiprop": "url|size|mime",
            "iiurlwidth": 3840,
        }
        pages = client.get(COMMONS, params=query).json()["query"]["pages"].values()
        photos = [
            (page["pageid"], info)
            for page in pages
            for info in page.get("imageinfo", [])
            if info["mime"] == "image/jpeg"
            and max(info["width"], info["height"]) >= 2500
        ]
        for number, info in photos[:10]:
            target = folder / f"{number}.jpg"
            url = info["thumburl"] if info["width"] > 3840 else info["url"]
            if not target.exists() and (data := load(url)):
                target.write_bytes(data)
            time.sleep(1.5)


if __name__ == "__main__":
    panoramas(Path(sys.argv[1]) / "panoramas")
    commons(Path(sys.argv[1]) / "commons")
