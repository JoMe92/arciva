import arciva_imaging
import pytest

from backend.app import schemas
from backend.app.native_module import NATIVE_FOLDER
from backend.app.services import camera_profiles
from backend.app.services.camera_profiles import (
    PROFILES,
    STANDARD,
    chose_itself,
    offered,
    used_look,
)


def _exif(make: str, model: str, **notes: str | int) -> dict[str, str | int]:
    found: dict[str, str | int] = {"EXIF:Make": make, "EXIF:Model": model}
    return found | {f"MakerNotes:{name}": value for name, value in notes.items()}


def _own(metadata: dict[str, str]) -> set[str]:
    return {o.profile.id for o in offered(metadata) if o.in_camera}


def test_fujifilm_tables_ship_with_the_lightcraft_notice() -> None:
    notice = (NATIVE_FOLDER / "src" / "LightCraft-LICENSE.txt").read_text("utf-8")
    assert "https://github.com/storytold/lightcraft" in notice
    assert "Copyright (c) 2026 ArtCraft Team and the LightCraft contributors" in notice
    assert arciva_imaging.LIGHTCRAFT_LICENSE.splitlines() == notice.splitlines()


def test_every_look_of_a_camera_exists():
    names = [*camera_profiles._FUJI_FORTE.split()]
    assert {f"fujifilm-{name}" for name in names} <= PROFILES.keys()
    for maker, looks in (
        ("sony", f"{camera_profiles._SONY_STYLES} {camera_profiles._SONY_LOOKS}"),
        ("canon", camera_profiles._CANON),
        ("nikon", camera_profiles._NIKON_NEWEST),
    ):
        assert {f"{maker}-{name}" for name in looks.split()} <= PROFILES.keys()
    for maker, looks in (
        ("fujifilm", [*camera_profiles._FUJI_USED.values()]),
        ("fujifilm", [*camera_profiles._FUJI_GRAY.values()]),
        ("sony", [*camera_profiles._SONY_USED.values()]),
        ("nikon", [*camera_profiles._NIKON_USED.values()]),
    ):
        assert {f"{maker}-{name}" for name in looks} <= PROFILES.keys()


@pytest.mark.parametrize(
    "model, has, lacks",
    [
        ("X-Pro1", "pro-neg-hi-v2", "classic-chrome"),
        ("X-T1", "classic-chrome", "acros"),
        ("X-T2", "acros-r", "eterna-v2"),
        ("X-E3", "astia-v2", "eterna-v2"),
        ("X-T3", "eterna-v2", "classic-neg-v2"),
        ("X-T30", "eterna-v2", "classic-neg-v2"),
        ("X-T30 II", "eterna-bleach-bypass-v2", "nostalgic-neg"),
        ("X100V", "classic-neg-v2", "eterna-bleach-bypass-v2"),
        ("GFX100S", "nostalgic-neg", "reala-ace"),
        ("X100VI", "reala-ace", "forte-chrome"),
        ("X-T6", "forte-chrome", None),
        ("A camera of the future", "forte-chrome", None),
    ],
)
def test_fujifilm_cameras_have_the_looks_of_their_generation(model, has, lacks):
    own = _own(_exif("FUJIFILM", model))
    assert f"fujifilm-{has}" in own
    assert f"fujifilm-{lacks}" not in own


def test_other_looks_of_the_maker_come_last_and_the_standard_first():
    offers = offered(_exif("FUJIFILM", "X-T3"))
    assert offers[0].profile.id == STANDARD
    in_camera = [offer.in_camera for offer in offers]
    assert in_camera == sorted(in_camera, reverse=True)
    assert {o.profile.maker for o in offers[1:]} == {"fujifilm"}
    assert len(offers) == 1 + len(camera_profiles._FUJI_FORTE.split())


def test_new_edits_offer_one_profile_per_look_and_old_edits_keep_their_ids() -> None:
    offers = {o.profile.id: o for o in offered(_exif("FUJIFILM", "X-E3"))}
    for look in (
        "astia",
        "velvia",
        "pro-neg-hi",
        "pro-neg-std",
        "eterna",
        "classic-neg",
        "eterna-bleach-bypass",
    ):
        old = f"fujifilm-{look}"
        new = f"{old}-v2"
        assert old not in offers
        assert offers[new].previous == PROFILES[old]
        assert not offers[new].profile.measured
        for key in (old, new):
            assert camera_profiles.chosen({"quick_fix": {"profile": key}}) == key
    assert offers["fujifilm-classic-chrome"].previous is None


def test_makers_do_not_get_the_looks_of_others():
    assert "sony-landscape" in _own(_exif("SONY", "ILCE-6400"))
    assert "sony-film" not in _own(_exif("SONY", "ILCE-6400"))
    assert "sony-film" in _own(_exif("SONY", "ILCE-7M4"))
    assert "canon-faithful" in _own(_exif("Canon", "Canon EOS R6"))
    assert "nikon-flat-monochrome" not in _own(_exif("NIKON CORPORATION", "NIKON Z 6"))
    assert "nikon-flat-monochrome" in _own(_exif("NIKON CORPORATION", "NIKON Z6_3"))
    for unknown in (None, {}, _exif("Panasonic", "DC-S5")):
        assert [o.profile.id for o in offered(unknown)] == [STANDARD]


@pytest.mark.parametrize("metadata", [None, _exif("SONY", "ILCE-6400")])
def test_identify_a_copied_profile(metadata: dict[str, str] | None) -> None:
    regular = offered(metadata)
    assert offered(metadata, "missing") == offered(metadata, STANDARD) == regular
    old, new = "fujifilm-velvia", "fujifilm-velvia-v2"
    extra = [offer for offer in offered(metadata, old) if offer not in regular]
    expected = camera_profiles.OfferedProfile(PROFILES[new], False, PROFILES[old])
    assert extra == [expected]
    assert offered(metadata, new) == offered(metadata, old)


@pytest.mark.parametrize(
    "metadata, look",
    [
        (_exif("FUJIFILM", "X", FilmMode="F0/Standard (Provia)"), "fujifilm-provia"),
        (
            _exif("FUJIFILM", "X", FilmMode="F2/Fujichrome (Velvia)"),
            "fujifilm-velvia-v2",
        ),
        (
            _exif(
                "FUJIFILM",
                "X",
                FilmMode="F1b/Studio Portrait Smooth Skin Tone (Astia)",
            ),
            "fujifilm-astia-v2",
        ),
        (_exif("FUJIFILM", "X", FilmMode="Classic Chrome"), "fujifilm-classic-chrome"),
        (
            _exif("FUJIFILM", "X", FilmMode="Classic Negative"),
            "fujifilm-classic-neg-v2",
        ),
        (
            _exif("FUJIFILM", "X", FilmMode="Bleach Bypass"),
            "fujifilm-eterna-bleach-bypass-v2",
        ),
        (_exif("FUJIFILM", "X", FilmMode="Pro Neg. Hi"), "fujifilm-pro-neg-hi-v2"),
        (_exif("FUJIFILM", "X", FilmMode="Pro Neg. Std"), "fujifilm-pro-neg-std-v2"),
        (_exif("FUJIFILM", "X", FilmMode="Eterna"), "fujifilm-eterna-v2"),
        (_exif("FUJIFILM", "X", Saturation="Acros Red Filter"), "fujifilm-acros-r"),
        (_exif("FUJIFILM", "X", Saturation="B&W Sepia"), "fujifilm-sepia"),
        (_exif("FUJIFILM", "X", Saturation="None (B&W)"), "fujifilm-monochrome"),
        (_exif("SONY", "ILCE-7M4", CreativeStyle="IN"), "sony-instant"),
        (_exif("SONY", "ILCE-7M4", CreativeStyle="Vivid 2"), "sony-vivid-2"),
        (_exif("SONY", "ILCE-7M3", CreativeStyle="Standard"), "sony-standard"),
        (_exif("Canon", "R6", PictureStyle="Fine Detail"), "canon-fine-detail"),
        (_exif("Canon", "R6", PictureStyle="Auto"), None),
        (
            _exif(
                "NIKON CORPORATION",
                "Z",
                PictureControlName="My own",
                PictureControlBase="Vivid",
            ),
            "nikon-vivid",
        ),
        # As the import stores them.
        (
            _exif("FUJIFILM", "X-T2", FilmMode=1536, Saturation=0),
            "fujifilm-classic-chrome",
        ),
        (_exif("FUJIFILM", "X100VI", FilmMode=0, Saturation=0), "fujifilm-provia"),
        (_exif("FUJIFILM", "X-T5", FilmMode=2816, Saturation=0), "fujifilm-reala-ace"),
        (_exif("FUJIFILM", "X-T5", FilmMode=9999, Saturation=0), None),
        (_exif("FUJIFILM", "X-T2", Saturation=1281), "fujifilm-acros-r"),
        (_exif("SONY", "ILCE-9M3", CreativeStyle=2), "sony-neutral"),
        (_exif("SONY", "ILCE-7M4", CreativeStyle=17), "sony-instant"),
        (_exif("SONY", "DSLR-A200", CreativeStyle=2), None),
        (_exif("SONY", "ILCE-7RM3A", CreativeStyle="Standard"), "sony-standard"),
        (_exif("SONY", "SLT-A58", CreativeStyle="BW"), "sony-black-white"),
        (_exif("Canon", "Canon EOS 6D", PictureStyle=132), "canon-neutral"),
        (_exif("Canon", "Canon EOS R6", PictureStyle=135), None),
        (
            _exif("NIKON CORPORATION", "NIKON Z 30", PictureControlBase="FLAT"),
            "nikon-flat",
        ),
        (_exif("Panasonic", "S5"), None),
        (None, None),
    ],
)
def test_the_look_the_camera_was_set_to(metadata, look):
    assert used_look(metadata) == look


def test_edits_name_a_profile():
    assert camera_profiles.chosen(None) is None
    assert camera_profiles.chosen({"quick_fix": {"profile": "no such"}}) is None
    assert camera_profiles.chosen({"quick_fix": {"profile": STANDARD}}) is None
    edits = {"quick_fix": {"profile": "fujifilm-velvia"}}
    assert camera_profiles.chosen(edits) == "fujifilm-velvia"
    saved = schemas.QuickFixAdjustments.model_validate(edits["quick_fix"])
    assert saved.model_dump(exclude_none=True) == edits["quick_fix"]


def test_a_camera_that_chose_the_look_itself():
    nikon = _exif("NIKON CORPORATION", "NIKON Z 6", PictureControlName="AUTO")
    assert chose_itself(nikon) and used_look(nikon) is None
    assert chose_itself(_exif("Canon", "Canon EOS R6", PictureStyle=135))
    assert not chose_itself(_exif("Canon", "Canon EOS R6", PictureStyle=132))
    vivid = _exif("NIKON CORPORATION", "NIKON Z 6", PictureControlName="VIVID")
    assert not chose_itself(vivid)
    assert not chose_itself(None)
