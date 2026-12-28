"""The edits of a photo, looks, and templates for layers.

The native module gets the same JSON, see `QuickFixAdjustments` in Chroma Lab. Everybody
else imports these from `schemas`.
"""

from typing import Annotated, Any, Dict, List, Literal, Optional, Self, Tuple, Union
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)


class CropRect(BaseModel):
    """Visible part of the photo, as fractions of its size."""

    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    width: float = Field(gt=0, le=1)
    height: float = Field(gt=0, le=1)


#: Every control stays far below this. The renderer calculates with 32 bits, in which
#: larger numbers become infinite.
Amount = Annotated[float, Field(ge=-1000, le=1000, allow_inf_nan=False)]


class CropSettings(BaseModel):
    aspect_ratio: Optional[Union[Amount, str]] = (
        0.0  # 0.0 = Original/Free? Or use specific values like "1:1".
    )
    rotation: Amount = 0.0
    rect: Optional[CropRect] = None

    @field_validator("aspect_ratio")
    @classmethod
    def parse_ratio(cls, value):
        """Accept "3:2" as well as 1.5; anything unusable means no crop."""
        if not isinstance(value, str):
            return value
        width, _, height = value.partition(":")
        try:
            ratio = float(width) / float(height or 1)
        except (ValueError, ZeroDivisionError):
            return 0.0
        return ratio if 0 < ratio <= 1000 else 0.0


Share = Annotated[float, Field(ge=0, le=1)]
#: From -1 to 1, where 0 changes nothing.
Change = Annotated[float, Field(ge=-1, le=1)]
Degrees = Annotated[float, Field(ge=0, le=360)]


class ExposureSettings(BaseModel):
    exposure: Amount = 0.0
    contrast: Amount = 1.0
    highlights: Amount = 0.0
    shadows: Amount = 0.0
    #: The brightest and the darkest tones.
    whites: Change = 0.0
    blacks: Change = 0.0
    #: The middle. Black and white stay.
    brightness: Change = 0.0


class ColorSettings(BaseModel):
    temperature: Amount = 0.0
    tint: Amount = 0.0
    saturation: Amount = 0.0
    vibrance: Amount = 0.0


GrainProfile = Literal[
    "bw-fine-50",
    "bw-classic-400",
    "bw-modern-100",
    "bw-modern-400",
    "bw-pushed-1600",
    "bw-pushed-3200",
    "neg-portrait-160",
    "neg-portrait-400",
    "neg-everyday-200",
    "neg-lowlight-800",
    "slide-50",
    "slide-100",
    "cine-50d",
    "cine-250d",
    "cine-500t",
    "cine-super16",
    "cine-super8",
]


class GrainSettings(BaseModel):
    amount: Amount = 0.0
    #: The simple grain. Without meaning if there is a profile.
    size: Literal["fine", "medium", "coarse"] = "medium"
    #: One that behaves like film. The others below only count with it, and what is
    #: missing has the standard of the renderer.
    profile: Optional[GrainProfile] = None
    #: Times the size of the profile.
    scale: Optional[Annotated[float, Field(ge=0.5, le=2)]] = None
    roughness: Optional[Share] = None
    #: Of the film: 35 mm, 6x7 or 4x5.
    format: Optional[Literal["small", "medium", "large"]] = None
    #: From 0 (gray) to 1 (independent colors).
    color: Optional[Share] = None
    shadows: Optional[Share] = None
    midtones: Optional[Share] = None
    highlights: Optional[Share] = None
    #: Which grain a photo gets where. Belongs to the single photo.
    seed: Optional[Annotated[int, Field(ge=0, le=2**32 - 1)]] = None


#: A place in a photo before geometry and crop, as fractions of its width and height.
#: A mask may begin or end outside of the photo.
Coordinate = Annotated[float, Field(ge=-10, le=10, allow_inf_nan=False)]
Position = Tuple[Coordinate, Coordinate]


def _is_convex(value: Tuple[Position, ...]) -> Tuple[Position, ...]:
    """Nothing else is a photo seen from another side, and the renderer would divide by
    zero."""
    for number, (x, y) in enumerate(value):
        (ax, ay), (bx, by) = value[(number + 1) % 4], value[(number + 2) % 4]
        if (ax - x) * (by - ay) - (ay - y) * (bx - ax) < 1e-6:
            raise ValueError(
                "The corners need a convex shape, clockwise from the top left"
            )
    return value


#: Top left, top right, bottom right, bottom left.
Corners = Annotated[
    Tuple[Position, Position, Position, Position], AfterValidator(_is_convex)
]


class GuideLine(BaseModel):
    """What should be vertical or horizontal in the photo."""

    model_config = ConfigDict(populate_by_name=True, serialize_by_alias=True)

    start: Position = Field(alias="from")
    end: Position = Field(alias="to")
    direction: Literal["vertical", "horizontal"]


class PerspectiveGuides(BaseModel):
    """How the corners were found, so that they can be changed. The renderer ignores
    it."""

    mode: Literal["vertical", "horizontal", "both", "auto"]
    lines: List[GuideLine] = Field(default_factory=list, max_length=4)
    #: 1 is straight.
    strength: Annotated[float, Field(ge=0, le=1.2)] = 1.0
    aspect: Change = 0.0


class GeometrySettings(BaseModel):
    vertical: Amount = 0.0
    horizontal: Amount = 0.0
    flipVertical: bool = False
    flipHorizontal: bool = False
    #: The places of the upright photo that become the corners of the result.
    corners: Optional[Corners] = None
    guides: Optional[PerspectiveGuides] = None


class CurvePoint(BaseModel):
    x: Amount
    y: Amount


class ChannelCurve(BaseModel):
    #: Far more than anybody sets by hand.
    points: List[CurvePoint] = Field(max_length=1000)


class CurvesSettings(BaseModel):
    intensity: Amount = 1.0
    master: Optional[ChannelCurve] = None
    red: Optional[ChannelCurve] = None
    green: Optional[ChannelCurve] = None
    blue: Optional[ChannelCurve] = None
    #: Changes the brightness and keeps the color.
    luminance: Optional[ChannelCurve] = None


class LevelRange(BaseModel):
    """Spreads the tones from `black` to `white` over `outBlack` to `outWhite`."""

    black: Share = 0.0
    white: Share = 1.0
    #: More than 1 makes the middle brighter.
    gamma: Annotated[float, Field(ge=0.1, le=10)] = 1.0
    outBlack: Share = 0.0
    outWhite: Share = 1.0


class LevelsSettings(BaseModel):
    master: Optional[LevelRange] = None
    red: Optional[LevelRange] = None
    green: Optional[LevelRange] = None
    blue: Optional[LevelRange] = None


class HslRangeSettings(BaseModel):
    hue: Amount = 0.0
    saturation: Amount = 0.0
    luminance: Amount = 0.0


class HslSettings(BaseModel):
    red: Optional[HslRangeSettings] = None
    orange: Optional[HslRangeSettings] = None
    yellow: Optional[HslRangeSettings] = None
    green: Optional[HslRangeSettings] = None
    aqua: Optional[HslRangeSettings] = None
    blue: Optional[HslRangeSettings] = None
    purple: Optional[HslRangeSettings] = None
    magenta: Optional[HslRangeSettings] = None


class PointColor(BaseModel):
    """Changes the colors that are similar to one from the photo."""

    hue: Degrees
    saturation: Share
    luminance: Share
    #: How different a color may be, in degrees and as shares.
    hueRange: Annotated[float, Field(ge=1, le=180)] = 30.0
    saturationRange: Annotated[float, Field(ge=0, le=2)] = 0.5
    luminanceRange: Annotated[float, Field(ge=0, le=2)] = 0.5
    hueShift: Change = 0.0
    saturationShift: Change = 0.0
    luminanceShift: Change = 0.0
    #: How much similar colors become the chosen one.
    uniformity: Share = 0.0


class GradingWheel(BaseModel):
    hue: Degrees = 0.0
    saturation: Share = 0.0
    luminance: Change = 0.0


class ColorGradingSettings(BaseModel):
    shadows: Optional[GradingWheel] = None
    midtones: Optional[GradingWheel] = None
    highlights: Optional[GradingWheel] = None
    #: All tones.
    global_: Optional[GradingWheel] = Field(default=None, alias="global")
    #: How much the parts overlap.
    blending: Share = 0.5
    balance: Change = 0.0

    # `global` is a keyword of Python.
    model_config = ConfigDict(populate_by_name=True, serialize_by_alias=True)


class SplitToningSettings(BaseModel):
    shadowHue: Amount = 0.0
    shadowSat: Amount = 0.0
    highlightHue: Amount = 0.0
    highlightSat: Amount = 0.0
    balance: Amount = 0.0


class ColorsAside(BaseModel):
    """What waits while the photo is on the other side. It changes nothing."""

    saturation: Amount = 0.0
    vibrance: Amount = 0.0
    hsl: Optional[HslSettings] = None
    pointColors: Annotated[List[PointColor], Field(max_length=8)] = Field(
        default_factory=list
    )
    colorGrading: Optional[ColorGradingSettings] = None
    splitToning: Optional[SplitToningSettings] = None


class BlackWhiteSettings(BaseModel):
    """Shades of gray, in which every color can be darker or brighter."""

    enabled: bool = True
    red: Change = 0.0
    orange: Change = 0.0
    yellow: Change = 0.0
    green: Change = 0.0
    aqua: Change = 0.0
    blue: Change = 0.0
    purple: Change = 0.0
    magenta: Change = 0.0
    #: The interface puts it back when the photo is switched to the other side.
    aside: Optional[ColorsAside] = None


class VignetteSettings(BaseModel):
    amount: Amount = 0.0
    midpoint: Amount = 0.5
    roundness: Amount = 0.5
    feather: Amount = 0.5


class SharpenSettings(BaseModel):
    amount: Amount = 0.0
    #: Pixels. The renderer needs memory for each of them.
    radius: Annotated[float, Field(ge=0, le=40)] = 1.0
    threshold: Amount = 0.0
    #: From 0 (everything) to 1 (only strong edges).
    masking: Share = 0.0


class TextureSettings(BaseModel):
    amount: Change = 0.0


class DefringeSettings(BaseModel):
    """Takes the color from purple and green fringes at edges."""

    purple: Share = 0.0
    green: Share = 0.0


class ClaritySettings(BaseModel):
    amount: Amount = 0.0


class DehazeSettings(BaseModel):
    amount: Amount = 0.0


class DenoiseSettings(BaseModel):
    luminance: Amount = 0.0
    color: Amount = 0.0


class LensDistortionSettings(BaseModel):
    k1: Amount = 0.0
    k2: Amount = 0.0


#: A length, as a fraction of the long edge of the photo.
Length = Annotated[float, Field(ge=0, le=10)]
Quarters = Annotated[int, Field(ge=0, le=3)]
#: Name of a file from services/edit_images.py.
EditImageName = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]


class BrushStroke(BaseModel):
    """A line drawn with a round brush."""

    #: x, y, x, y, …
    points: List[Coordinate] = Field(min_length=2, max_length=8000)
    radius: Length
    #: From 0 (soft) to 1 (sharp).
    hardness: Share = 0.0
    opacity: Share = 1.0
    #: Takes away what earlier strokes painted.
    erase: bool = False

    @field_validator("points")
    @classmethod
    def _in_pairs(cls, value: List[float]) -> List[float]:
        if len(value) % 2:
            raise ValueError("A point needs two numbers")
        return value


Strokes = Annotated[List[BrushStroke], Field(min_length=1, max_length=500)]


class _MaskPart(BaseModel):
    #: How the part changes the mask of the parts before it.
    op: Literal["add", "subtract", "intersect"] = "add"
    invert: bool = False


class LinearMask(_MaskPart):
    """Everything before `start`, nothing after `end`."""

    model_config = ConfigDict(populate_by_name=True, serialize_by_alias=True)

    type: Literal["linear"]
    start: Position = Field(alias="from")
    end: Position = Field(alias="to")


class RadialMask(_MaskPart):
    """The inside of an ellipse."""

    type: Literal["radial"]
    center: Position
    radius: Tuple[Length, Length]
    angle: Annotated[float, Field(ge=-360, le=360)] = 0.0
    feather: Share = 0.5


class BrushMask(_MaskPart):
    type: Literal["brush"]
    #: Without any, it masks nothing.
    strokes: List[BrushStroke] = Field(max_length=500)


class ImageMask(_MaskPart):
    """The brightness of an image of the whole photo, for example of a found object."""

    type: Literal["image"]
    image: EditImageName
    #: Quarters of a full turn, clockwise, since the image was made.
    quarters: Quarters = 0
    feather: Share = 0.0


class LumaMask(_MaskPart):
    """By brightness before all color adjustments."""

    type: Literal["luma"]
    min: Share = 0.0
    max: Share = 1.0
    feather: Share = 0.1


class ColorMask(_MaskPart):
    """By color before all color adjustments."""

    type: Literal["color"]
    color: Tuple[Share, Share, Share]
    tolerance: Share = 0.1
    feather: Share = 0.1


MaskPart = Annotated[
    Union[LinearMask, RadialMask, BrushMask, ImageMask, LumaMask, ColorMask],
    Field(discriminator="type"),
]


#: As many as the interface offers.
PointColors = Annotated[List[PointColor], Field(max_length=8)]


class LayerAdjustments(BaseModel):
    """The adjustments that make sense for a part of a photo."""

    exposure: Optional[ExposureSettings] = None
    color: Optional[ColorSettings] = None
    levels: Optional[LevelsSettings] = None
    curves: Optional[CurvesSettings] = None
    hsl: Optional[HslSettings] = None
    pointColors: Optional[PointColors] = None
    blackWhite: Optional[BlackWhiteSettings] = None
    colorGrading: Optional[ColorGradingSettings] = None
    splitToning: Optional[SplitToningSettings] = None
    sharpen: Optional[SharpenSettings] = None
    texture: Optional[TextureSettings] = None
    clarity: Optional[ClaritySettings] = None
    dehaze: Optional[DehazeSettings] = None


#: The renderer has the same limit.
MAX_LAYERS = 16


class Layer(BaseModel):
    id: str = Field(min_length=1, max_length=40)
    name: str = Field(default="", max_length=60)
    enabled: bool = True
    opacity: Share = 1.0
    adjustments: LayerAdjustments = Field(default_factory=LayerAdjustments)
    #: Without any part, the layer changes the whole photo.
    mask: List[MaskPart] = Field(default_factory=list, max_length=20)
    #: The template it was made from.
    preset: Optional[str] = Field(default=None, max_length=40)


def is_drawn(layer: Dict[str, Any]) -> bool:
    """Whether the mask was painted or found in one photo and fits no other."""
    return any(part.get("type") in ("brush", "image") for part in layer.get("mask", []))


class Repair(BaseModel):
    """Copies from another place, as it is or fitted to the surroundings."""

    type: Literal["clone", "heal"]
    strokes: Strokes
    #: From the place to its source.
    offset: Position
    opacity: Share = 1.0
    #: It covers dust that was found, and not a place that the user painted.
    dust: Optional[Literal[True]] = None


class Patch(BaseModel):
    """An image instead of a part of the photo, for example without an object."""

    type: Literal["patch"]
    image: EditImageName
    #: x, y, width, height
    rect: Tuple[Share, Share, Share, Share]
    quarters: Quarters = 0
    opacity: Share = 1.0


RetouchStep = Annotated[Union[Repair, Patch], Field(discriminator="type")]


Triple = Tuple[Share, Share, Share]
Exponent = Annotated[float, Field(ge=0.1, le=10)]


class FilmPaper(BaseModel):
    """How a development profile prints the tones. See native/src/film.rs."""

    contrast: Change = 0.0
    saturation: Annotated[float, Field(ge=0, le=3)] = 1.0
    #: Exponents for red, green and blue.
    curve: Tuple[Exponent, Exponent, Exponent] = (1.0, 1.0, 1.0)
    #: The color of black and of white.
    low: Triple = (0.0, 0.0, 0.0)
    high: Triple = (1.0, 1.0, 1.0)


class FilmSettings(BaseModel):
    """Develops a scan of film, before all other edits."""

    kind: Literal["color", "bw", "slide"]
    #: Values of the scan that become black and white. In a negative, black is the
    #: bright film base.
    black: Triple
    white: Triple
    brightness: Change = 0.0
    contrast: Change = 0.0
    blacks: Change = 0.0
    whites: Change = 0.0
    temperature: Change = 0.0
    tint: Change = 0.0
    saturation: Annotated[float, Field(ge=0, le=3)] = 1.0
    #: Only to show which one was chosen. Its values are in `paper`.
    profile: Optional[str] = Field(default=None, max_length=80)
    paper: Optional[FilmPaper] = None


def _limited_to(most: float) -> Any:
    return Field(ge=-most, le=most, allow_inf_nan=False)


#: Values of a profile. The native module accepts no others.
Shares = Annotated[List[Annotated[float, _limited_to(5)]], Field(max_length=6)]
Waves = Annotated[
    List[Annotated[float, _limited_to(5)]], Field(min_length=9, max_length=9)
]
SixShares = Annotated[Shares, Field(min_length=6)]


class LookValues(BaseModel):
    """What a profile does to colors. See `Look` in the crate color-profiles."""

    model_config = ConfigDict(extra="forbid")

    curve: Annotated[List[Share], Field(min_length=15, max_length=15)]
    cast: Annotated[
        List[Annotated[float, _limited_to(6)]], Field(min_length=2, max_length=2)
    ] = Field(default_factory=lambda: [0.0, 0.0])
    matrix: SixShares = Field(default_factory=lambda: [0.0] * 6)
    mix: Optional[Annotated[Shares, Field(min_length=3, max_length=3)]] = None
    chroma: Waves = Field(default_factory=lambda: [0.0] * 9)
    chroma_tilt: Waves = Field(default_factory=lambda: [0.0] * 9)
    hue: Waves = Field(default_factory=lambda: [0.0] * 9)
    hue_tilt: Waves = Field(default_factory=lambda: [0.0] * 9)
    light: Waves = Field(default_factory=lambda: [0.0] * 9)
    toning: Annotated[
        List[Annotated[float, _limited_to(1)]], Field(min_length=6, max_length=6)
    ] = Field(default_factory=lambda: [0.0] * 6)

    @field_validator("curve")
    @classmethod
    def _rises(cls, value: List[float]) -> List[float]:
        if any(a > b for a, b in zip(value, value[1:])):
            raise ValueError("A tone curve must not fall")
        return value


Kelvin = Annotated[float, Field(ge=1000, le=30000, allow_inf_nan=False)]
ProfileName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]


class OwnProfile(BaseModel):
    """A profile that the user made. Its values are here, so that the photo stays as it
    is when the profile is deleted. The id and the name only show which one it was."""

    id: Optional[UUID] = None
    name: ProfileName
    look: LookValues


class CalibrationLight(BaseModel):
    kelvin: Kelvin
    #: Shares of the other two channels, so that gray stays gray.
    matrix: SixShares


class CalibrationSettings(BaseModel):
    """The true colors of a camera. Like `OwnProfile`, with its values."""

    id: Optional[UUID] = None
    name: ProfileName
    #: The one that suits the light in the photo is used, or a mix of two.
    lights: List[CalibrationLight] = Field(min_length=1, max_length=8)


Neutral = Annotated[float, Field(ge=0.001, le=1000, allow_inf_nan=False)]


class Development(BaseModel):
    """How a RAW photo is developed, before all other edits."""

    #: One of those in services/camera_profiles.py.
    profile: Optional[str] = Field(default=None, max_length=80)
    #: Counts instead of `profile`.
    ownProfile: Optional[OwnProfile] = None
    calibration: Optional[CalibrationSettings] = None
    #: What the sensor measured for gray, from a color chart in the same light.
    neutral: Optional[Tuple[Neutral, Neutral, Neutral]] = None


class LookupTableSettings(BaseModel):
    """A lookup table over the finished colors."""

    #: The content of a table, see services/lookup_tables.py.
    externalId: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
    intensity: Share = 1.0
    #: Only to show which one was chosen.
    name: Optional[ProfileName] = None


class LookStepAdjustments(LayerAdjustments):
    """What a look can do to a finished picture."""

    lut: Optional[LookupTableSettings] = None
    grain: Optional[GrainSettings] = None
    vignette: Optional[VignetteSettings] = None


class CameraProfile(BaseModel):
    """As in `Development`. Without both, it is the standard one."""

    profile: Optional[str] = Field(default=None, max_length=80)
    ownProfile: Optional[OwnProfile] = None


class ProfilesOfLook(BaseModel):
    """A look with a camera profile sets that of the photo, which it cannot mix in."""

    set: CameraProfile = Field(default_factory=CameraProfile)
    #: Comes back when the look leaves, unless the user chose another one since.
    before: CameraProfile = Field(default_factory=CameraProfile)


class LookStep(BaseModel):
    """A look over the user's own light and color, below the layers.

    Its values are here, so that the photo stays as it is when the look is changed or
    deleted.
    """

    #: Only to show which one it is: of a saved look, or the name of a built-in one.
    id: Optional[str] = Field(default=None, max_length=80)
    name: Optional[ProfileName] = None
    strength: Share = 1.0
    adjustments: LookStepAdjustments = Field(default_factory=LookStepAdjustments)
    profiles: Optional[ProfilesOfLook] = None


class QuickFixAdjustments(Development):
    film: Optional[FilmSettings] = None
    lut: Optional[LookupTableSettings] = None
    crop: Optional[CropSettings] = None
    exposure: Optional[ExposureSettings] = None
    color: Optional[ColorSettings] = None
    grain: Optional[GrainSettings] = None
    geometry: Optional[GeometrySettings] = None
    levels: Optional[LevelsSettings] = None
    curves: Optional[CurvesSettings] = None
    hsl: Optional[HslSettings] = None
    pointColors: Optional[PointColors] = None
    blackWhite: Optional[BlackWhiteSettings] = None
    colorGrading: Optional[ColorGradingSettings] = None
    splitToning: Optional[SplitToningSettings] = None
    vignette: Optional[VignetteSettings] = None
    sharpen: Optional[SharpenSettings] = None
    texture: Optional[TextureSettings] = None
    clarity: Optional[ClaritySettings] = None
    dehaze: Optional[DehazeSettings] = None
    denoise: Optional[DenoiseSettings] = None
    defringe: Optional[DefringeSettings] = None
    distortion: Optional[LensDistortionSettings] = None
    look: Optional[LookStep] = None
    #: Repairs of single places, applied before everything else.
    retouch: Optional[List[RetouchStep]] = Field(default=None, max_length=500)
    #: Adjustments of parts of the photo, the lowest layer first.
    layers: Optional[List[Layer]] = Field(default=None, max_length=MAX_LAYERS)

    def image_names(self) -> set[str]:
        """Files from services/edit_images.py that are needed to show the photo."""
        parts = [part for layer in self.layers or [] for part in layer.mask]
        steps = [*parts, *(self.retouch or [])]
        return {step.image for step in steps if isinstance(step, (ImageMask, Patch))}

    def lookup_tables(self) -> List[LookupTableSettings]:
        """Those of the photo and of its look."""
        in_look = self.look.adjustments.lut if self.look else None
        return [table for table in (in_look, self.lut) if table]


class LookAdjustments(QuickFixAdjustments):
    """Film, crop, geometry, distortion and repairs depend on the single photo, and so
    do layers whose mask was painted or found in it. A look contains no other look."""

    @model_validator(mode="before")
    @classmethod
    def _drop_framing(cls, value: Any) -> Any:
        if not isinstance(value, dict):
            return value
        framing = {"film", "crop", "geometry", "distortion", "retouch"}
        # And these on the camera and the light.
        framing |= {"calibration", "neutral"}
        return {
            key: item for key, item in value.items() if key not in {*framing, "look"}
        }

    @field_validator("grain")
    @classmethod
    def _drop_seed(cls, value: Optional[GrainSettings]) -> Optional[GrainSettings]:
        return value and value.model_copy(update={"seed": None})

    @field_validator("layers")
    @classmethod
    def _drop_drawn_layers(cls, value: Optional[List[Layer]]) -> Optional[List[Layer]]:
        return [x for x in value or [] if not is_drawn(x.model_dump())] or None


SavedName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)
]
Category = Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)]


class _ValuesOfLook(BaseModel):
    adjustments: Optional[LookAdjustments] = None
    #: The look that the photo has over these adjustments. It becomes part of the new
    #: one.
    over: Optional[LookStep] = None
    #: As in `LookOut`, to bring back a look that was deleted. Without meaning with
    #: `over`.
    own: Optional[LookAdjustments] = None

    @model_validator(mode="after")
    def _changes_something(self) -> Self:
        given = [self.adjustments, self.over and self.over.adjustments]
        if self.adjustments is not None and not any(
            part and part.model_dump(exclude_none=True) for part in given
        ):
            raise ValueError("A look needs at least one adjustment")
        return self


class LookIn(_ValuesOfLook):
    name: SavedName
    #: If it is missing, a look that is replaced keeps its own.
    category: Optional[Category] = None
    adjustments: LookAdjustments


class LookPatch(_ValuesOfLook):
    """What is missing stays."""

    name: Optional[SavedName] = None
    category: Optional[Category] = None


class LookOut(BaseModel):
    id: UUID
    name: str
    category: str
    adjustments: dict[str, Any]
    #: What of it the photo had in its own sliders, if it had a look besides them.
    own: Optional[dict[str, Any]] = None


#: They fit every photo.
PresetMaskPart = Annotated[
    Union[LinearMask, RadialMask, LumaMask, ColorMask], Field(discriminator="type")
]


def _without_drawn(value: Any) -> Any:
    if not isinstance(value, list):
        return value
    return [part for part in value if not is_drawn({"mask": [part]})]


PresetMask = Annotated[
    List[PresetMaskPart], BeforeValidator(_without_drawn), Field(max_length=20)
]


PresetStart = Literal[
    "brush", "linear", "radial", "object", "background", "luma", "color", "whole"
]


def plain_name(value: Any) -> Any:
    """Without soft hyphens. Translations have them, nobody sees them, and they would
    make two names of one."""
    return value.replace("\u00ad", "") if isinstance(value, str) else value


PresetName = Annotated[SavedName, BeforeValidator(plain_name)]


class PresetBrush(BaseModel):
    size: Length
    hardness: Share = 0.0
    flow: Share = 1.0


class PresetLayerSettings(BaseModel):
    """What a new layer begins with. Parts of its mask that were painted or found belong
    to one photo and are left out."""

    opacity: Share = 1.0
    adjustments: LayerAdjustments = Field(default_factory=LayerAdjustments)
    #: How the user says where the layer applies.
    start: PresetStart = "whole"
    mask: PresetMask = Field(default_factory=list)
    brush: Optional[PresetBrush] = None


class PresetLayer(PresetLayerSettings):
    name: PresetName


class LayerPresetSettings(PresetLayerSettings):
    #: Several layers instead of one, the lowest first. The values above are unused then.
    group: Optional[
        Annotated[List[PresetLayer], Field(min_length=2, max_length=MAX_LAYERS)]
    ] = None


class LayerPresetIn(LayerPresetSettings):
    name: PresetName


class LayerPresetPatch(BaseModel):
    """What is missing stays."""

    name: Optional[PresetName] = None
    opacity: Optional[Share] = None
    adjustments: Optional[LayerAdjustments] = None
    start: Optional[PresetStart] = None
    mask: Optional[PresetMask] = None
    #: None takes it away.
    brush: Optional[PresetBrush] = None
    #: The place in the list, from 0.
    position: Optional[Annotated[int, Field(ge=0, le=10_000)]] = None


class LayerPresetOut(LayerPresetSettings):
    id: UUID
    name: str
    position: int
