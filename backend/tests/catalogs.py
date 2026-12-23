"""Small catalogs of other programs, made for tests."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any


def _fill(path: Path, tables: dict[str, tuple[str, list[tuple[Any, ...]]]]) -> bytes:
    path.unlink(missing_ok=True)
    db = sqlite3.connect(path)
    for name, (columns, rows) in tables.items():
        names = columns.split()
        db.execute(f"CREATE TABLE {name} ({', '.join(names)})")
        marks = ", ".join("?" * len(names))
        db.executemany(f"INSERT INTO {name} VALUES ({marks})", rows)
    db.commit()
    db.close()
    return path.read_bytes()


EDITED = """s = { AlreadyApplied = false,
Blacks2012 = 0,
Contrast2012 = 50,
ConvertToGrayscale = false,
CropAngle = 0,
CropBottom = 0.75,
CropLeft = 0.25,
CropRight = 0.75,
CropTop = 0.25,
Exposure2012 = 1.1,
HasCrop = true,
MaskGroupBasedCorrections = { { CorrectionActive = true, What = "Correction" } },
ProcessVersion = "15.4",
Sharpness = 40,
ToneCurvePV2012 = { 0, 0, 255, 255 },
WhiteBalance = "As Shot",
}"""
UNTOUCHED = """s = { CropBottom = 1, CropLeft = 0, CropRight = 1, CropTop = 0,
Exposure2012 = 0, ProcessVersion = "15.4", Sharpness = 40, ColorNoiseReduction = 25,
Temperature = 5200, Tint = 5, WhiteBalance = "As Shot" }"""


def lightroom(path: Path) -> bytes:
    """Three photos and a video. The first is edited and has a virtual copy."""
    image = (
        "id_local rootFile masterImage pick rating colorLabels orientation captureTime "
        "fileFormat"
    )
    album = "com.adobe.ag.library.collection"
    return _fill(
        path,
        {
            "AgLibraryRootFolder": (
                "id_local absolutePath name",
                [(1, "/Volumes/Photos/", "Photos")],
            ),
            "AgLibraryFolder": (
                "id_local pathFromRoot rootFolder",
                [(1, "2023/Norway/", 1), (2, "2022/", 1)],
            ),
            "AgLibraryFile": (
                "id_local folder baseName extension sidecarExtensions",
                [
                    (1, 1, "Fjord", "JPG", ""),
                    (2, 1, "IMG_1", "JPG", None),
                    (3, 2, "IMG_1", "CR3", "JPG,xmp"),
                    (4, 2, "Clip", "MOV", ""),
                ],
            ),
            "Adobe_images": (
                image,
                [
                    (11, 1, None, 1.0, 4, "Rot", "AB", "2023-07-01T10:00:00", "JPG"),
                    (12, 1, 11, 0, 2, "", "AB", "2023-07-01T10:00:00", "JPG"),
                    (13, 2, None, -1.0, None, "Orange", "BC", "2023-07-02", "JPG"),
                    (14, 3, None, 0, None, "", "AB", "2022-01-02", "RAW"),
                    (15, 4, None, 0, 5, "", "AB", "2022-01-02", "VIDEO"),
                ],
            ),
            "Adobe_imageDevelopSettings": (
                "image text",
                [
                    (11, EDITED),
                    (12, "s = { ConvertToGrayscale = true }"),
                    (13, UNTOUCHED),
                    (14, "s = { broken"),
                ],
            ),
            "AgLibraryKeyword": (
                "id_local name parent",
                [(1, None, None), (2, "Norway", 1), (3, "Oslo", 2)],
            ),
            "AgLibraryKeywordImage": ("image tag", [(11, 3), (14, 2)]),
            "AgLibraryIPTC": ("image caption", [(11, "A boat on the water")]),
            "AgLibraryCollection": (
                "id_local creationId name parent systemOnly",
                [
                    (1, "com.adobe.ag.library.group", "Travel", None, 0),
                    (2, album, "Norway", 1, 0),
                    (3, "com.adobe.ag.library.smart_collection", "Best", None, 0),
                    (4, album, "quick collection", None, 1),
                ],
            ),
            "AgLibraryCollectionImage": (
                "collection image",
                [(2, 11), (4, 11), (4, 14)],
            ),
        },
    )


def capture_one(path: Path) -> bytes:
    kinds = (
        "Collection AlbumCollection ProjectCollection VirtualFolderCollection "
        "TrashCollection SmartCollection VariantDefaultLayer VariantAdjustmentLayer "
        "LocalAdjustmentsLayer"
    ).split()
    number = {name: index for index, name in enumerate(kinds, start=1)}
    layer = (
        "Z_PK Z_ENT ZVARIANT ZEXPOSURE ZSATURATION ZROTATION ZCROP ZFLIP "
        "ZWHITEBALANCE ZGRADATIONCURVE"
    )
    default = number["VariantDefaultLayer"]
    adjusted = number["VariantAdjustmentLayer"]
    return _fill(
        path,
        {
            "ZENTITIES": ("Z_ENT ZNAME", list((v, k) for k, v in number.items())),
            "ZPATHLOCATION": (
                "Z_PK ZISRELATIVE ZRELATIVEPATH ZMACROOT ZWINROOT ZVOLUME",
                [(1, 0, "Photos\\Wedding", None, "D:\\", None)],
            ),
            "ZIMAGE": (
                "Z_PK ZIMAGEFILENAME ZIMAGELOCATION ZWIDTH ZHEIGHT ZEXP_DATE "
                "ZISTRASHED",
                [
                    (1, "DSC_1.NEF", 1, 600, 400, 1688200000, 0),
                    (2, "DSC_2.NEF", 1, 600, 400, 1688200000, 1),
                    (3, "DSC_3.NEF", 1, 600, 400, 1688200000, 0),
                ],
            ),
            "ZVARIANT": (
                "Z_PK ZIMAGE ZINDEX ZADJUSTMENTLAYER",
                [(1, 1, 0, 2), (2, 1, 1, 4), (3, 3, 0, None)],
            ),
            "ZVARIANTLAYER": (
                layer,
                [
                    (1, default, 1, 0, 0, 90, "300;200;400;600", 0, "2;1;1.5", None),
                    (
                        *(2, adjusted, 1, 1.1, -20, 95, "300;200;200;300", 0),
                        *("2.4;1;1.2", "0,0;0.5,0.6;1,1"),
                    ),
                    (3, default, 2, 0, 0, 90, "300;200;400;600", 0, "2;1;1.5", None),
                    (4, adjusted, 2, None, 0, None, None, None, None, None),
                    (5, number["LocalAdjustmentsLayer"], 1, *[None] * 7),
                    (6, default, 3, 0, 0, 0, "300;200;600;400", 0, "2;1;1.5", None),
                ],
            ),
            "ZVARIANTMETADATA": (
                "ZLAYER ZBASIC_RATING ZCOLOR_TAG_INDEX ZCONTENT_KEYWORDS "
                "ZCONTENT_DESCRIPTION",
                [
                    (2, 5, 4, "People|Bride||2,Rings||1", "The vows"),
                    (4, 3, 2, None, None),
                    (6, 0, 0, None, None),
                ],
            ),
            "ZCOLLECTION": (
                "Z_PK Z_ENT ZNAME ZPARENT",
                [
                    (1, number["VirtualFolderCollection"], "Root", None),
                    (2, number["ProjectCollection"], "Weddings", 1),
                    (3, number["AlbumCollection"], "Best of", 2),
                    (4, number["TrashCollection"], "Trash", 1),
                ],
            ),
            "ZDOCUMENTCONTENT": ("ZROOTCOLLECTION", [(1,)]),
            "ZIMAGEINCOLLECTION": ("ZCOLLECTION ZIMAGE", []),
            "ZVARIANTINCOLLECTION": ("ZCOLLECTION ZVARIANT", [(3, 1)]),
        },
    )
