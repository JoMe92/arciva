"""What is read from other programs, and how their edits become ours."""

from __future__ import annotations

import json
import math
import sqlite3

import numpy as np
import pytest

from backend.app.services.moving import adobe, capture_one, catalog, lightroom
from backend.app.services.moving.catalog import CatalogError, CatalogFile
from backend.app.services.moving.catalogs import _open
from backend.app.services.moving.edits import PhotoFacts, crop_to_rect, curve_through
from backend.app.services.moving.google import read_google
from backend.app.services.moving.light import balance_change, light_of
from backend.app.services.moving.lua import LuaError, read_table
from backend.app.services.moving.record import PhotoRecord, label_color, normal_path
from backend.app.services.moving.xmp import read_xmp, record_in_photo
from backend.tests import catalogs

PHOTO = PhotoFacts((600, 400))
RAW = PhotoFacts((600, 400), is_raw=True, maker="FUJIFILM", light=light_of(5000, 0))

XMP = """<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:tiff="http://ns.adobe.com/tiff/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
    xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/"
    xmp:Rating="4" xmp:Label="Grün" tiff:Orientation="6" xmpDM:pick="1"
    crs:ProcessVersion="15.4" crs:Exposure2012="+1.10" crs:HasCrop="False"
    crs:CropLeft="0.1" crs:Vibrance="+20">
   <dc:subject><rdf:Bag><rdf:li>Oslo</rdf:li><rdf:li>Norway</rdf:li></rdf:Bag>
   </dc:subject>
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">A boat</rdf:li></rdf:Alt>
   </dc:description>
   <crs:ToneCurvePV2012><rdf:Seq><rdf:li>0, 0</rdf:li><rdf:li>128, 150</rdf:li>
    <rdf:li>255, 255</rdf:li></rdf:Seq></crs:ToneCurvePV2012>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>"""


def test_lua_tables_are_read():
    text = 's = { A = -0.5, B = "a \\"b\\"\\n", ["c d"] = true, E = { 0, 1, }, F = {} }'
    assert read_table(text) == {
        "A": -0.5,
        "B": 'a "b"\n',
        "c d": True,
        "E": [0, 1],
        "F": [],
    }


@pytest.mark.parametrize(
    "text", ["", "s = 5", "s = {", "s = { a = os.exit() }", "s = " + "{" * 500]
)
def test_other_lua_is_refused(text):
    with pytest.raises(LuaError):
        read_table(text)


def test_lightroom_catalog(tmp_path):
    path = tmp_path / "a.lrcat"
    catalogs.lightroom(path)
    catalog = _open(path)
    assert isinstance(catalog, lightroom.LightroomCatalog)
    photos = {photo.path: photo.record for photo in catalog.photos()}
    catalog.close()

    root = "/Volumes/Photos"
    assert set(photos) == {
        f"{root}/2023/Norway/Fjord.JPG",
        f"{root}/2023/Norway/IMG_1.JPG",
        f"{root}/2022/IMG_1.CR3",
        f"{root}/2022/IMG_1.JPG",
    }
    first = photos[f"{root}/2023/Norway/Fjord.JPG"]
    assert (first.rating, first.label, first.pick, first.year) == (4, "Rot", 1, 2023)
    assert first.keywords == ["Oslo", "Norway"]
    assert first.description == "A boat on the water"
    assert first.albums == ["Travel/Norway"]
    assert first.edits["Exposure2012"] == 1.1
    assert [(copy.rating, copy.edits) for copy in first.copies] == [
        (2, {"ConvertToGrayscale": True})
    ]
    second = photos[f"{root}/2023/Norway/IMG_1.JPG"]
    assert (second.pick, second.orientation, second.edits) == (-1, 6, {})
    assert catalog.notes.left == {
        "smart_albums": 1,
        "videos": 1,
        "masks": 1,
        "unreadable": 1,
    }
    assert catalog.notes.folders == {root: 3}
    # Nothing is lost on the way through the database.
    assert (
        PhotoRecord.from_json(json.loads(json.dumps(first.to_json()))).to_json()
        == first.to_json()
    )


def test_capture_one_catalog(tmp_path):
    path = tmp_path / "a.cocatalogdb"
    catalogs.capture_one(path)
    catalog = _open(path)
    assert isinstance(catalog, capture_one.CaptureOneCatalog)
    photos = {photo.path: photo.record for photo in catalog.photos()}
    catalog.close()

    assert set(photos) == {
        "D:/Photos/Wedding/DSC_1.NEF",
        "D:/Photos/Wedding/DSC_3.NEF",
    }
    first = photos["D:/Photos/Wedding/DSC_1.NEF"]
    assert (first.rating, first.label, first.year) == (5, "Green", 2023)
    assert first.keywords == ["Bride", "People", "Rings"]
    assert first.description == "The vows"
    assert first.albums == ["Weddings/Best of"]
    assert [(copy.rating, copy.label) for copy in first.copies] == [(3, "Orange")]
    assert photos["D:/Photos/Wedding/DSC_3.NEF"].to_json() == {"year": 2023}
    assert catalog.notes.left == {"masks": 1}

    # Turned by 95 degrees, of which 90 are those of the camera.
    assert capture_one.quarters_of(first.edits) == 1
    edits = capture_one.to_adjustments(first.edits, PHOTO)
    assert edits["exposure"]["exposure"] == pytest.approx(0.5)
    assert edits["color"]["saturation"] == -0.2
    assert edits["color"]["temperature"] > 0.1
    assert edits["curves"]["master"]["points"][1] == {"x": 0.5, "y": 0.6}
    crop = edits["crop"]
    assert crop["rotation"] == -5
    # Half of the turned photo is half of the photo as it is stored.
    assert crop["rect"] == {"x": 0.25, "y": 0.25, "width": 0.5, "height": 0.5}


def test_a_catalog_cannot_run_its_own_code(tmp_path):
    path = tmp_path / "a.lrcat"
    catalogs.lightroom(path)
    db = sqlite3.connect(path)
    db.execute("DROP TABLE AgLibraryIPTC")
    db.execute("CREATE VIEW AgLibraryIPTC AS SELECT 11 AS image, 'x' AS caption")
    db.commit()
    db.close()
    file = CatalogFile(path)
    assert not file.has("AgLibraryIPTC")
    assert list(file.rows("AgLibraryIPTC", "image caption")) == []
    file.close()


def test_a_catalog_cannot_hide_code_in_a_virtual_table(tmp_path):
    path = tmp_path / "a.lrcat"
    catalogs.lightroom(path)
    db = sqlite3.connect(path)
    db.execute("DROP TABLE AgLibraryIPTC")
    db.execute(
        "CREATE VIEW endless AS WITH RECURSIVE n(image, caption) AS "
        "(SELECT 1, 'x' UNION ALL SELECT image + 1, 'x' FROM n) SELECT * FROM n"
    )
    db.execute(
        "CREATE VIRTUAL TABLE AgLibraryIPTC USING "
        "fts5(image, caption, content='endless')"
    )
    db.commit()
    db.close()
    file = CatalogFile(path)
    assert not file.has("AgLibraryIPTC")
    assert file.has("Adobe_images")
    file.close()


def test_a_catalog_is_only_read(tmp_path):
    path = tmp_path / "a.lrcat"
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE a (b)")
    db.execute("INSERT INTO a VALUES (1)")
    db.execute("CREATE VIRTUAL TABLE words USING fts5(text)")
    db.execute("CREATE VIEW seen AS SELECT b FROM a")
    db.commit()
    db.close()
    file = CatalogFile(path)
    assert [row["b"] for row in file.rows("a", "b")] == [1]
    for refused in (
        "SELECT * FROM words WHERE words MATCH 'x*'",
        "SELECT * FROM seen",
        "ATTACH DATABASE ':memory:' AS other",
        "DELETE FROM a",
    ):
        with pytest.raises(sqlite3.DatabaseError):
            file._db.execute(refused).fetchall()
    file.close()


def test_a_catalog_cannot_be_read_for_ever(tmp_path, monkeypatch):
    path = tmp_path / "a.lrcat"
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE a (b)")
    db.executemany("INSERT INTO a VALUES (?)", [(n,) for n in range(2000)])
    db.commit()
    db.close()
    monkeypatch.setattr(catalog, "_STEPS", 100)
    file = CatalogFile(path)
    # Slow on purpose: each row with each other one.
    slow = "WHERE (SELECT count(*) FROM a AS x, a AS y WHERE x.b + y.b < a.b) < 0"
    monkeypatch.setattr(catalog, "_MAX_WAIT", 0.05)
    with pytest.raises(CatalogError, match="damaged"):
        list(file.rows("a", "b", slow))
    file.close()


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (b"PK\3\4", "ZIP"),
        (b"hello", "no catalog"),
        (b"SQLite format 3\0" + b"x" * 5000, "damaged"),
    ],
)
def test_other_files_are_refused(tmp_path, data, message):
    path = tmp_path / "a.lrcat"
    path.write_bytes(data)
    with pytest.raises(CatalogError, match=message):
        _open(path)


def test_xmp_is_read():
    record = read_xmp(XMP)
    assert (record.rating, record.label, record.pick) == (4, "Grün", 1)
    assert record.orientation == 6
    assert record.keywords == ["Oslo", "Norway"]
    assert record.description == "A boat"
    # The crop is left over from before it was taken back.
    assert record.edits == {
        "Exposure2012": 1.1,
        "Vibrance": 20,
        "ToneCurvePV2012": [0, 0, 128, 150, 255, 255],
    }


def test_exiftool_finds_the_same():
    record = record_in_photo(
        {
            "XMP:Rating": 4,
            "XMP:Label": "Grün",
            "XMP:Subject": ["Oslo", "Norway"],
            "XMP:ProcessVersion": "15.4",
            "XMP:Exposure2012": 1.1,
            "XMP:HasCrop": False,
            "XMP:CropLeft": 0.1,
            "XMP:ToneCurvePV2012": ["0, 0", "128, 150", "255, 255"],
            "XMP:WhiteBalance": "Custom",
            "XMP:ColorTemperature": 4000,
        }
    )
    assert record.rating == 4
    assert record.edits["Temperature"] == 4000
    assert record.edits["ToneCurvePV2012"] == [0, 0, 128, 150, 255, 255]
    assert "CropLeft" not in record.edits


def test_xmp_of_darktable_and_a_rejected_photo():
    record = read_xmp(
        XMP.replace('xmp:Rating="4"', 'xmp:Rating="-1"')
        .replace('xmp:Label="Grün"', "")
        .replace(' xmpDM:pick="1"', "")
        .replace(
            "<dc:subject>",
            '<d:colorlabels xmlns:d="http://darktable.sf.net/"><rdf:Seq>'
            "<rdf:li>3</rdf:li></rdf:Seq></d:colorlabels><dc:subject>",
        )
    )
    assert (record.rating, record.label, record.pick) == (None, "Blue", -1)


@pytest.mark.parametrize("text", ["", "<a", "<!DOCTYPE a [<!ENTITY b 'c'>]><a>&b;</a>"])
def test_broken_xmp_is_refused(text):
    with pytest.raises(ValueError):
        read_xmp(text)


def test_google_description():
    record = read_google(
        json.dumps(
            {
                "title": "a.jpg",
                "description": "A boat",
                "favorited": True,
                "people": [{"name": "Kim\0"}, {"name": "\ud83d"}],
                "photoTakenTime": {"timestamp": "1688200000"},
            }
        )
    )
    assert (record.description, record.pick, record.year) == ("A boat", 1, 2023)
    # Neither a zero nor half a sign can be stored.
    record.add(PhotoRecord())
    assert record.keywords == ["Kim", "?"]
    for text in ("[]", "{", "[" * 100_000):
        with pytest.raises(ValueError):
            read_google(text)


def test_labels_and_paths_of_other_systems():
    assert label_color("Gelb") == label_color(" JAUNE ") == "Yellow"
    assert label_color("Orange") is label_color(None) is None
    # The same name, written by macOS and by Windows.
    assert normal_path("D:\\Fotos\\Mu\u0308ll.JPG") == normal_path("d:/fotos/Müll.jpg")


def test_an_untouched_photo_has_no_edits():
    assert adobe.used_settings(read_table(catalogs.UNTOUCHED)) == {}
    exported = {"AlreadyApplied": "True", "Exposure2012": "+2.00"}
    assert adobe.used_settings(exported) == {}
    old = {"ProcessVersion": "5.0", "Brightness": 50, "Contrast": 25}
    assert adobe.used_settings(old) == {}
    assert capture_one.to_adjustments({}, PHOTO) is None


def _adobe(photo=PHOTO, **settings):
    return adobe.to_adjustments(adobe.used_settings(settings), photo)


def test_lightroom_edits_stay_within_the_limits():
    edits = _adobe(
        Exposure2012=5, Contrast2012=-100, Vibrance=100, Saturation=-100, Dehaze=-50
    )
    assert edits["exposure"]["exposure"] == 2
    assert edits["exposure"]["contrast"] == 0.6
    assert edits["color"]["saturation"] == -1
    assert "dehaze" not in edits
    assert set(edits) == {"exposure", "color"}


def test_colors_and_curves_of_lightroom():
    edits = _adobe(
        HueAdjustmentBlue=-50,
        SplitToningShadowHue=220,
        SplitToningShadowSaturation=20,
        ToneCurvePV2012Red=[0, 10, 255, 255],
        Blacks2012=-50,
        Whites2012=40,
    )
    assert edits["hsl"] == {"blue": {"hue": -0.5, "saturation": 0, "luminance": 0}}
    assert edits["splitToning"]["shadowHue"] == 220
    assert edits["splitToning"]["shadowSat"] == 0.1
    assert edits["curves"]["red"]["points"][0]["y"] == pytest.approx(10 / 255, abs=1e-3)
    assert (edits["exposure"]["whites"], edits["exposure"]["blacks"]) == (0.2, -0.15)
    assert "master" not in edits["curves"] and "colorGrading" not in edits


def test_black_and_white_of_lightroom():
    mix = {"GrayMixerBlue": -40, "GrayMixerRed": 10}
    edits = _adobe(ConvertToGrayscale="True", Saturation=30, HueAdjustmentRed=5, **mix)
    assert set(edits) == {"blackWhite"}
    colors = edits["blackWhite"]
    assert (colors["enabled"], colors["blue"], colors["red"]) == (True, -0.2, 0.05)
    # It is noted for photos in color, too.
    assert _adobe(**mix) is None


def test_color_grading_of_lightroom():
    edits = _adobe(
        SplitToningShadowHue=220,
        SplitToningShadowSaturation=20,
        SplitToningBalance=10,
        ColorGradeMidtoneHue=40,
        ColorGradeMidtoneSat=30,
        ColorGradeGlobalLum=-10,
        ColorGradeBlending=80,
    )
    assert set(edits) == {"colorGrading"}
    grading = edits["colorGrading"]
    assert grading["shadows"] == {"hue": 220, "saturation": 0.1, "luminance": 0}
    assert grading["midtones"] == {"hue": 40, "saturation": 0.15, "luminance": 0}
    assert grading["global"]["luminance"] == -0.05
    assert (grading["blending"], grading["balance"]) == (0.8, -0.1)
    assert "highlights" not in grading
    assert _adobe(ColorGradeMidtoneHue=40, ColorGradeBlending=80) is None


def test_details_of_lightroom():
    edits = _adobe(
        Texture=-30,
        Sharpness=50,
        SharpenEdgeMasking=60,
        DefringePurpleAmount=4,
        DefringeGreenAmount=20,
    )
    assert edits["texture"] == {"amount": -0.3}
    assert edits["sharpen"]["masking"] == 0.6
    assert edits["defringe"] == {"purple": 0.2, "green": 1}
    assert "clarity" not in edits


def test_curves_that_do_nothing_are_left_out():
    assert curve_through([0, 0, 128, 128, 255, 255]) == []
    lifted = curve_through([], black=0.05)
    assert lifted[0] == {"x": 0, "y": 0.05} and lifted[-1] == {"x": 1, "y": 1}


def test_profile_of_the_camera():
    assert _adobe(RAW, CameraProfile="Camera Classic Chrome")["profile"] == (
        "fujifilm-classic-chrome"
    )
    assert _adobe(RAW, CameraProfile="Adobe Color") is None
    assert _adobe(RAW, CameraProfile="Camera ASTIA/Soft")["profile"] == (
        "fujifilm-astia-v2"
    )
    assert _adobe(PHOTO, CameraProfile="Camera Classic Chrome") is None


def test_white_balance_in_kelvin():
    def color(kelvin, tint=0):
        edits = _adobe(RAW, WhiteBalance="Custom", Temperature=kelvin, Tint=tint)
        return edits["color"] if edits else {"temperature": 0, "tint": 0}

    assert abs(color(5000)["temperature"]) < 0.01
    # A higher number makes a photo warmer, a positive tint more magenta.
    assert color(6500)["temperature"] > 0.1 > -0.1 > color(3800)["temperature"]
    assert color(5000, 30)["tint"] > 0.1 > -0.1 > color(5000, -30)["tint"]
    # Without knowing what the camera assumed, nothing is guessed.
    unknown = PhotoFacts((600, 400), is_raw=True)
    assert _adobe(unknown, WhiteBalance="Custom", Temperature=3000) is None


@pytest.mark.parametrize(
    ("kelvin", "xy"), [(2856, (0.4476, 0.4074)), (5000, (0.3451, 0.3516))]
)
def test_light_has_the_color_of_a_glowing_body(kelvin, xy):
    light = light_of(kelvin, 0)
    assert light[:2] / light.sum() == pytest.approx(xy, abs=0.002)
    assert balance_change(light, light) == (0, 0)


@pytest.mark.parametrize("angle", [0, 7, -12])
def test_crop_shows_the_same_part(angle):
    """Checked against a frame on the photo, whose corners Lightroom stores."""
    width, height = PHOTO.stored_size
    turn = math.radians(angle)
    right = np.array([math.cos(turn), math.sin(turn)])
    down = np.array([-math.sin(turn), math.cos(turn)])
    center, frame = np.array([330.0, 180.0]), (240.0, 150.0)
    first = center - right * frame[0] / 2 - down * frame[1] / 2
    last = center + right * frame[0] / 2 + down * frame[1] / 2
    crop = _adobe(
        HasCrop=True,
        CropLeft=first[0] / width,
        CropTop=first[1] / height,
        CropRight=last[0] / width,
        CropBottom=last[1] / height,
        CropAngle=angle,
    )["crop"]
    rect = crop["rect"]
    assert (rect["width"] * width, rect["height"] * height) == pytest.approx(
        frame, abs=0.1
    )
    assert crop["aspect_ratio"] == pytest.approx(frame[0] / frame[1], abs=1e-3)
    # Arciva turns the photo about its center, against the clock, and then crops it.
    corner = first - np.array([width, height]) / 2
    x = corner[0] * math.cos(turn) + corner[1] * math.sin(turn) + width / 2
    y = -corner[0] * math.sin(turn) + corner[1] * math.cos(turn) + height / 2
    assert (rect["x"] * width, rect["y"] * height) == pytest.approx((x, y), abs=0.1)


def test_impossible_crops_are_left_out():
    assert crop_to_rect((0, 0), (0, 0), 0, (600, 400)) is None
    assert crop_to_rect((300, 200), (600, 400), 80, (600, 400)) is None
    assert crop_to_rect((300, 200), (600, 400), 0, (0, 0)) is None
