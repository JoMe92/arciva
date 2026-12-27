import re

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    EmailStr,
    Field,
    PlainSerializer,
    SecretStr,
    StringConstraints,
    field_validator,
    model_validator,
)
from typing import Annotated, Any, Dict, List, Literal, Optional, Tuple, Union
from datetime import date, datetime, timezone
from enum import Enum
from uuid import UUID

from .originals import LocationState


def _with_time_zone(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


# SQLite returns times without a time zone, which browsers take for local time.
UtcDatetime = Annotated[
    datetime,
    PlainSerializer(_with_time_zone, return_type=str, when_used="json"),
]


#: Of a list. More photos than any library has, and still a number for each database.
MAX_ROWS = 1_000_000_000


def _comparable(value: datetime) -> datetime:
    """In UTC. Near the ends of the calendar, databases cannot work with a time zone."""
    if not 1900 <= value.year <= 9000:
        raise ValueError("The time has to be between the years 1900 and 9000.")
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


#: For questions about what has changed.
Moment = Annotated[datetime, AfterValidator(_comparable)]

# Control characters, which PostgreSQL refuses in part, and those that turn the direction
# of the text around them.
_INVISIBLE = re.compile(
    "[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]"
)


def one_line(value: Any) -> Any:
    if not isinstance(value, str):
        return value
    return " ".join(_INVISIBLE.sub("", " ".join(value.split())).split())


def _lines(value: Any) -> Any:
    return _INVISIBLE.sub("", value).strip() if isinstance(value, str) else value


OneLine = Annotated[str, BeforeValidator(one_line)]
SeveralLines = Annotated[str, BeforeValidator(_lines)]


class UserOut(BaseModel):
    id: UUID
    email: EmailStr
    is_owner: bool = False
    second_factor: bool = False
    # The server requires one, so nothing else works before it is set up.
    second_factor_missing: bool = False
    # Whether the interface offers the tools for scans of film.
    analog_tools: bool = False


class MeChange(BaseModel):
    analog_tools: bool


class MeOut(UserOut):
    #: Devices that logged in for the first time and that the user has not looked at.
    new_devices: int = 0
    #: What was changed about the login since then, on another device.
    login_changes: list[str] = Field(default_factory=list)


class AuthSignupRequest(BaseModel):
    email: EmailStr
    # What makes a good one is decided in services/passwords.py.
    password: str = Field(..., max_length=1024)
    setup_code: Optional[str] = Field(default=None, max_length=100)


class AuthLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., max_length=1024)
    # Of the authenticator app, or one of the recovery codes.
    code: Optional[str] = Field(default=None, max_length=40)


class PasswordChange(BaseModel):
    current_password: str = Field(..., max_length=1024)
    new_password: str = Field(..., max_length=1024)


class SignupState(BaseModel):
    open: bool
    needs_code: bool = False


class OwnPassword(BaseModel):
    """The password of the user who is logged in, for changes that matter."""

    own_password: str = Field(..., max_length=1024)


class AccountCreate(OwnPassword):
    email: EmailStr
    password: str = Field(..., max_length=1024)


class AccountPassword(OwnPassword):
    new_password: str = Field(..., max_length=1024)
    # For somebody who lost the phone and the recovery codes.
    remove_second_factor: bool = False


class AccountLock(OwnPassword):
    locked: bool


class AccountOut(BaseModel):
    id: UUID
    email: str
    is_owner: bool
    locked: bool
    second_factor: bool
    created_at: UtcDatetime
    last_seen_at: Optional[UtcDatetime]
    used_bytes: int


class SecondFactorSetup(BaseModel):
    secret: str
    # A picture as a data address.
    qr_code: str


class SecondFactorCode(BaseModel):
    code: str = Field(..., max_length=40)


class SecondFactorRemoval(OwnPassword):
    code: str = Field(..., max_length=40)


class RecoveryCodes(BaseModel):
    codes: List[str]


class DeviceOut(BaseModel):
    id: UUID
    name: str
    ip_address: Optional[str]
    created_at: UtcDatetime
    last_seen_at: UtcDatetime
    current: bool
    # Whether it logged in for the first time since the user last looked.
    new: bool


class SecurityEventOut(BaseModel):
    kind: str
    email: Optional[str]
    detail: Optional[str]
    device: Optional[str]
    ip_address: Optional[str]
    created_at: UtcDatetime


# For the photos of a phone: none, all, or without screenshots and documents.
PhoneConsent = Literal["no", "photos", "yes"]
# What a photo itself demands, see `ai_consent`.
Needs = Literal["no", "photos", "said", "doubt", "yes"]


class AiState(BaseModel):
    # "Claude Code" or "Codex", and who receives the photos.
    program: str
    company: str
    installed: bool
    signed_in: bool
    # Receives questions and descriptions for the search, if it is not the company.
    search_service: Optional[str]
    # The search by meaning works, with descriptions or the look of the photos.
    can_search: bool
    # It may start without being asked.
    searches_by_itself: bool
    sign_in_command: Optional[str]
    enabled: bool
    # Why the photos wait, and when the limit of the plan ends, if that is known.
    problem: Optional[str]
    resets_at: Optional[UtcDatetime]
    # Photos nobody asked about, and those by the state of their analysis.
    new: int
    waiting: int
    done: int
    failed: int
    # Of those that are done: judged by an earlier version, which kept no reasons.
    unexplained: int
    # Whether the AI may see the photos of a phone, and whether the user has said so.
    phone: PhoneConsent
    phone_answered: bool


class AiSwitch(BaseModel):
    enabled: bool
    # Whom the page belongs to. In another tab, somebody else can have logged in.
    account: Optional[UUID] = None


class AiPhone(BaseModel):
    consent: PhoneConsent
    account: Optional[UUID] = None


class AiProgram(BaseModel):
    """A program that can choose the photos of a search, with the plan of the user."""

    id: Literal["claude", "codex"]
    name: str
    installed: bool
    signed_in: bool
    sign_in_command: Optional[str]


class AiSearchState(BaseModel):
    # The name of the text service.
    service: str
    # Whose key is used, and the end of an own one. The key itself is never sent.
    key: Optional[Literal["own", "server"]]
    key_end: Optional[str]
    problem: Optional[str]
    # The service makes embeddings of the descriptions: how many, of how many.
    prepare: bool
    prepared: int
    described: int
    # Who reads the candidates and chooses the photos.
    chooser: Literal["claude", "codex", "service"]
    programs: List[AiProgram]
    by_itself: bool
    # Whether the look of the photos is compared as well, on the server itself.
    look: Literal["on", "waiting", "off"]
    # How many descriptions are read for one question at most.
    candidates: int


class AiSearchChange(BaseModel):
    prepare: Optional[bool] = None
    chooser: Optional[Literal["claude", "codex", "service"]] = None
    by_itself: Optional[bool] = None


class AiServiceKey(BaseModel):
    # Checked by the route, as the usual message of a wrong value repeats the value.
    key: SecretStr


class AiAnalyze(BaseModel):
    # Look once more at photos that were judged already.
    again: bool = False
    # Otherwise all that were never analyzed or, again, those without reasons.
    asset_ids: Optional[List[UUID]] = Field(default=None, max_length=20_000)


class AiOpinionPart(BaseModel):
    name: Literal["technique", "composition", "subject"]
    # From 0 to 100.
    score: int
    # Its share of the whole score.
    weight: float
    reason: Optional[str]


# Why the owner of a phone may not need a picture any longer.
DiscardReason = Literal["accident", "outdated", "short-lived", "no-content"]


class AiWorth(BaseModel):
    """Only for the photos of a phone: whether the owner still needs it."""

    # How much the owner would miss it in a year, from 0 to 100.
    missed: int
    reason: Optional[DiscardReason]
    sentence: str
    # Arciva suggests to delete it. Whatever the user says about the photo ends that.
    suggested: bool


class AiOpinion(BaseModel):
    """What the suggested rating of a photo is based on."""

    # From 0 to 100, and the stars that follow from it.
    score: int
    rating: int
    # What the photo seems to aim for, by which it was judged.
    intent: Optional[str]
    # Without reasons if an earlier version judged the photo.
    parts: List[AiOpinionPart]
    # What developing or cropping could make better.
    improve: List[str]
    judge: Optional[str]
    judged_at: Optional[UtcDatetime]
    worth: Optional[AiWorth] = None


class RatingBasis(BaseModel):
    """Who gave the stars, if it was not the user, and why."""

    # A suggestion that was taken over, or the assistant in the chat.
    by: Literal["ai", "assistant"]
    reason: Optional[str] = None
    at: UtcDatetime


# Whether the backup of a phone sent a photo, or a user took that mark back. "unknown"
# could be from a phone, and nobody can tell any more.
PhotoSource = Literal["phone", "not-phone", "unknown"]
PhotoKind = Literal["photo", "screenshot", "document", "note", "received"]
# What lists show: photos of a phone, only those of one kind, or all others. Or all
# photos except the screenshots and documents of a phone.
SourceFilter = Literal[
    "phone",
    "not-phone",
    "unknown",
    "phone:photo",
    "phone:screenshot",
    "phone:document",
    "phone:note",
    "phone:received",
    "no-screenshots-or-documents",
]
# Who said what kind it is.
KindBy = Literal["rule", "model", "ai", "user"]


class AiQuestion(BaseModel):
    question: str = Field(min_length=1, max_length=300)
    project_id: Optional[UUID] = None
    # Ids of conditions the user took back.
    without: List[str] = Field(default_factory=list, max_length=20)
    source: Optional[SourceFilter] = None

    @field_validator("question", mode="before")
    @classmethod
    def _tidy(cls, value: Any) -> Any:
        return " ".join(value.split()) if isinstance(value, str) else value


class AiCondition(BaseModel):
    """What the question says about date, rating or people."""

    id: str
    label: str


class AiAnswer(BaseModel):
    # The best first.
    photos: List[UUID]
    # Photos with a description or a known look, and those that cannot be found.
    searched: int
    missed: int = 0
    # Photos that fit as well, but are too many to be listed.
    more: int = 0
    # All of them are true for the photos.
    conditions: List[AiCondition] = []
    # Why no model chose the photos, so that only their look counts.
    problem: Optional[str] = None


class AlikePhotos(BaseModel):
    # The photo itself, then the closest.
    photos: List[UUID]


class AiSuggestion(BaseModel):
    rating: int
    pick: bool
    # The owner of the phone will hardly miss it.
    discard: bool = False


class AiNote(BaseModel):
    words: List[str]
    # From 0 to 100.
    score: Optional[int]


class AiRatingsAccept(BaseModel):
    asset_ids: List[UUID] = Field(min_length=1, max_length=20_000)
    # Only in this project instead of all.
    project_id: Optional[UUID] = None


class AiRatingsAccepted(BaseModel):
    # Photos in projects that have the suggested rating now, for taking it back.
    links: List[UUID]
    photos: int
    kept: int
    without_project: int


class AiRatingsTakeBack(BaseModel):
    links: List[UUID] = Field(min_length=1, max_length=20_000)


class AgentStep(BaseModel):
    label: str
    state: Literal["working", "done", "failed", "declined"]


class AgentPhoto(BaseModel):
    id: UUID
    # Whose edits are meant.
    project_id: Optional[UUID] = None


class AgentChoice(BaseModel):
    id: str
    label: str


class AgentQuestion(BaseModel):
    """Something only the user decides."""

    id: str
    text: str
    # The same, one by one, so that the page can translate them.
    sentences: List[str] = Field(default_factory=list)
    button: str
    # Other ways to say yes, such as only a part of the photos.
    choices: List[AgentChoice] = Field(default_factory=list)
    # The first ones, and how many there are.
    photos: List[AgentPhoto]
    photo_count: int = 0


class AgentPlace(BaseModel):
    """Where to lead the user. A project or a photo has a page of its own."""

    page: Optional[
        Literal["projects", "library", "archive", "trash", "similar", "settings"]
    ] = None
    # The part of the settings, if it is about one.
    section: Optional[Literal["general", "account", "ai", "photos", "server"]] = None
    project_id: Optional[UUID] = None
    photo_id: Optional[UUID] = None
    # What to press there, one after the other. Each entry has the names a control has
    # on large and on small screens.
    point_at: List[List[str]] = Field(default_factory=list)
    theme: Optional[Literal["light", "dark", "system"]] = None


class AgentFile(BaseModel):
    url: str
    name: str


class AgentSource(BaseModel):
    """A page that knowledge of the assistant was checked against."""

    title: str
    urls: List[str]


class AgentAnswer(BaseModel):
    state: Literal["working", "done", "stopped", "failed"] = "working"
    text: str = ""
    # Why there is no answer, and when the limit of the plan ends, if that is known.
    problem: Optional[str] = None
    resets_at: Optional[UtcDatetime] = None
    steps: List[AgentStep] = Field(default_factory=list)
    photos: List[AgentPhoto] = Field(default_factory=list)
    # With those that are not in the list.
    photo_count: int = 0
    question: Optional[AgentQuestion] = None
    open: Optional[AgentPlace] = None
    files: List[AgentFile] = Field(default_factory=list)
    sources: List[AgentSource] = Field(default_factory=list)
    # Example pictures the user attached to the request.
    pictures: List[UUID] = Field(default_factory=list)
    # Photos that were changed, and those of orders that are not finished. "Continue"
    # goes on with them.
    changed: int = 0
    left: int = 0
    # Of those that are left: the server ended before it heard whether they are done.
    unsure: int = 0
    # What became of the photos, written by the application and not by the assistant.
    outcome: list[str] = Field(default_factory=list)
    # The page has to load its photos again when this number changes.
    changes: int = 0
    # "expired": the answer is too old, and what was needed to take it back is gone.
    undo: Literal["none", "possible", "done", "expired"] = "none"
    # Taking it back removes these new projects.
    new_projects: List[str] = Field(default_factory=list)
    # After it was taken back: changes that somebody has changed again since.
    kept: int = 0
    # Too old to go on with or to take back: what that needs is gone.
    old: bool = False


class AgentTurnOut(AgentAnswer):
    id: UUID
    chat_id: Optional[UUID] = None
    request: str
    created_at: UtcDatetime


class AgentChat(BaseModel):
    turns: List[AgentTurnOut]
    # Older requests of the chat that are not in the list.
    earlier: int = 0


class AgentChatOut(BaseModel):
    id: UUID
    title: str
    # Where the list shows the chat. Its requests are about the page that is open.
    project_id: Optional[UUID] = None
    project_title: Optional[str] = None
    archived: bool = False
    created_at: UtcDatetime
    # When the last request was asked.
    updated_at: UtcDatetime


class AgentWorking(BaseModel):
    chat_id: UUID
    turn_id: UUID


class AgentChats(BaseModel):
    chats: List[AgentChatOut]
    # The request the assistant works on. An account has one at a time.
    working: Optional[AgentWorking] = None


class AgentChatChange(BaseModel):
    """Only what is given changes. `project_id: null` takes the chat out of its project."""

    title: Optional[str] = Field(None, min_length=1, max_length=120)
    project_id: Optional[UUID] = None
    archived: Optional[bool] = None

    @field_validator("title", mode="before")
    @classmethod
    def _strip_title(cls, value: Any) -> Any:
        return " ".join(value.split()) if isinstance(value, str) else value


class AgentContext(BaseModel):
    """What the user sees while asking."""

    project_id: Optional[UUID] = None
    photo_id: Optional[UUID] = None
    selected: List[UUID] = Field(default_factory=list, max_length=200_000)


class AgentRequest(BaseModel):
    # Chosen by the page. If the answer to a request got lost, the page sends it again
    # with the same id, and nothing is done twice.
    id: Optional[UUID] = None
    # Also chosen by the page: a chat begins with its first request. Without it, the
    # request goes to the chat that was used last.
    chat_id: Optional[UUID] = None
    text: str = Field(min_length=1, max_length=4000)
    context: AgentContext = Field(default_factory=AgentContext)
    pictures: List[UUID] = Field(default_factory=list, max_length=4)

    @field_validator("text", mode="before")
    @classmethod
    def _strip_text(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class AgentPicture(BaseModel):
    id: UUID


class AgentDecision(BaseModel):
    question_id: str
    agreed: bool
    # One of the choices of the question, instead of its button.
    choice: Optional[str] = None


class AssetStatus(str, Enum):
    UPLOADING = "UPLOADING"
    QUEUED = "QUEUED"
    PROCESSING = "PROCESSING"
    READY = "READY"
    DUPLICATE = "DUPLICATE"
    MISSING_SOURCE = "MISSING_SOURCE"
    ERROR = "ERROR"


class ImgType(str, Enum):
    JPEG = "JPEG"
    RAW = "RAW"


class ColorLabel(str, Enum):
    NONE = "None"
    RED = "Red"
    GREEN = "Green"
    BLUE = "Blue"
    YELLOW = "Yellow"
    PURPLE = "Purple"


class MetadataInheritanceMode(str, Enum):
    ALWAYS = "always"
    ASK = "ask"
    NEVER = "never"


def _clean_tags(tags: List[str]) -> List[str]:
    """Trim tags and drop empty and repeated ones."""
    return list(dict.fromkeys(filter(None, map(one_line, tags))))


ProjectTags = Annotated[
    List[Annotated[str, Field(max_length=64)]],
    Field(max_length=50),
    AfterValidator(_clean_tags),
]


ProjectTitle = Annotated[OneLine, Field(min_length=1, max_length=200)]
ProjectClient = Annotated[OneLine, Field(max_length=200)]
ProjectNote = Annotated[SeveralLines, Field(max_length=10_000)]


class ProjectCreate(BaseModel):
    # Chosen by a device that makes projects without a connection. Sent again, it
    # answers with the project that is there already.
    id: Optional[UUID] = None
    title: ProjectTitle
    client: Optional[ProjectClient] = None
    note: Optional[ProjectNote] = None
    tags: ProjectTags = Field(default_factory=list)


class ProjectPreviewImage(BaseModel):
    asset_id: UUID
    thumb_url: Optional[str] = None
    medium_url: Optional[str] = None
    grid_url: Optional[str] = None
    order: int = 0
    width: Optional[int] = None
    height: Optional[int] = None


class ProjectOut(BaseModel):
    id: UUID
    title: str
    client: Optional[str]
    note: Optional[str]
    created_at: UtcDatetime
    updated_at: UtcDatetime
    asset_count: int = 0
    preview_images: List[ProjectPreviewImage] = Field(default_factory=list)
    # The setting of the user, which is the same in all projects.
    stack_pairs_enabled: bool = False
    tags: List[str] = Field(default_factory=list)
    archived: bool = False


class ProjectDelete(BaseModel):
    confirm_title: str = Field(..., min_length=1)
    delete_assets: bool = False


class ProjectUpdate(BaseModel):
    title: Optional[ProjectTitle] = None
    client: Optional[ProjectClient] = None
    note: Optional[ProjectNote] = None
    tags: Optional[ProjectTags] = None
    archived: Optional[bool] = None
    stack_pairs_enabled: Optional[bool] = None


# Uploads/Assets
# Of the whole file, as lowercase hex.
Sha256 = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]


PhotoFlag = Literal["none", "picked", "rejected"]


class PhotoMarks(BaseModel):
    rating: Optional[int] = Field(default=None, ge=0, le=5)
    color_label: Optional[ColorLabel] = None
    flag: Optional[PhotoFlag] = None


def _in_utc(time: datetime) -> datetime:
    try:
        # SQLite forgets the zone.
        return time.astimezone(timezone.utc)
    except OverflowError as exc:
        raise ValueError("There is no such time.") from exc


class UploadMarks(PhotoMarks):
    """What the user gave a photo on the phone, before the server knew it."""

    at: Annotated[AwareDatetime, AfterValidator(_in_utc)]


class UploadInitIn(BaseModel):
    filename: str = Field(min_length=1, max_length=1024)
    size_bytes: int = Field(ge=0)
    mime: str = Field(max_length=255)
    # Where the file was, from the folder the user chose.
    folder: Optional[str] = Field(default=None, max_length=4000)
    # Finds a file that is already there, and errors on the way.
    sha256: Optional[Sha256] = None
    # From the app of a phone: "phone" for files of its gallery, "not-phone" for those of
    # a card or drive, "unknown" if it cannot tell, as for those a user has picked.
    source: Optional[Literal["phone", "not-phone", "unknown"]] = None
    # The ID that the phone gave the photo. A wish: the answer has the one that counts.
    asset_id: Optional[UUID] = None
    # For the project of the upload. Without one, they are ignored.
    marks: Optional[UploadMarks] = None
    # The phone has edits for the photo, which it sends when the upload is complete.
    edits_follow: bool = False


class PhonePhoto(BaseModel):
    asset_id: UUID
    sha256: Sha256


class PhonePhotosIn(BaseModel):
    """Photos that the app backed up before it could say where they come from."""

    files: list[PhonePhoto] = Field(default=[], max_length=1000)
    # Checksums of files in the gallery that the app found on the server, for example
    # after it was installed again. This only answers what nobody knew.
    seen: list[Sha256] = Field(default=[], max_length=1000)


class PhonePhotosOut(BaseModel):
    marked: int


class ServerFeatures(BaseModel):
    """What this server can do. An app that is newer hides what is missing here."""

    features: list[str]


class UploadInitOut(BaseModel):
    asset_id: UUID
    upload_token: str
    max_bytes: int
    # The account has the file already. It need not be sent, only completed.
    known: bool = False


class UploadsBeginIn(BaseModel):
    # Without one, the photos go into the library only.
    project_id: Optional[UUID] = None
    files: list[UploadInitIn] = Field(min_length=1, max_length=50)


class BegunUploadOut(BaseModel):
    """Either an upload to go on with, a photo that is already there, or an error."""

    upload: Optional[UploadInitOut] = None
    # The account had the file. Nothing is left to do.
    existing_id: Optional[UUID] = None
    # Why this file cannot be sent. The others can.
    error: Optional[str] = None
    # 413 if the file is too large, 507 if there is no space left for it.
    status: Optional[int] = None


class UploadsBeginOut(BaseModel):
    """In the order of the request."""

    files: list[BegunUploadOut]


class UploadStateOut(BaseModel):
    # The next request goes on from here.
    received: int
    complete: bool


class FilesCheckIn(BaseModel):
    checksums: list[Sha256] = Field(max_length=1000)


class CheckedFileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    sha256: str
    state: Literal["new", "present", "trashed", "deleted"]
    # The photo with this file, unless it is new or deleted.
    asset_id: Optional[UUID] = None


class FilesCheckOut(BaseModel):
    files: list[CheckedFileOut]


class UploadCompleteIn(BaseModel):
    asset_id: UUID


class MoveFolder(BaseModel):
    path: str
    photos: int


class MoveSummary(BaseModel):
    """What a catalog of another program has."""

    photos: int = 0
    albums: int = 0
    # Photos with a rating, and so on.
    rated: int = 0
    labelled: int = 0
    flagged: int = 0
    with_keywords: int = 0
    edited: int = 0
    copies: int = 0
    # Where the photos are, those with the most photos first.
    folders: List[MoveFolder] = Field(default_factory=list)
    # What cannot be brought over, and in how many photos.
    left: Dict[str, int] = Field(default_factory=dict)


class MoveOut(BaseModel):
    id: UUID
    name: str
    app: Optional[str]
    state: Literal["reading", "ready", "failed"]
    problem: Optional[str]
    summary: Optional[MoveSummary]
    # Photos of the catalog that are in the library.
    arrived: int
    created_at: UtcDatetime


class MovePaths(BaseModel):
    paths: List[Annotated[str, Field(max_length=4096)]] = Field(max_length=1000)


class MoveMatch(BaseModel):
    # None if the catalog does not have the photo.
    photo_id: Optional[UUID] = None
    # Several photos have this name, and the folders do not tell them apart.
    unclear: bool = False
    # The photo has arrived before.
    arrived: bool = False


class MoveSidecar(BaseModel):
    name: str = Field(max_length=1024)
    text: str = Field(max_length=5_000_000)


class MovedUpload(BaseModel):
    """What belongs to a photo that is being uploaded."""

    app: str = Field(pattern=r"^[a-z][a-z-]{0,31}$")
    # Of a catalog.
    photo_id: Optional[UUID] = None
    # Its photos become a project.
    folder: Optional[str] = Field(default=None, max_length=400)
    sidecars: List[MoveSidecar] = Field(default_factory=list, max_length=4)


class MetadataStateOut(BaseModel):
    id: UUID
    link_id: UUID
    project_id: UUID
    rating: int
    color_label: ColorLabel
    picked: bool
    rejected: bool
    rating_basis: Optional[RatingBasis] = None
    edits: Optional[Dict[str, Any]] = None
    source_project_id: Optional[UUID] = None
    created_at: UtcDatetime
    updated_at: UtcDatetime


class PhotoEdits(BaseModel):
    edits: dict[str, Any]


class AssetListItem(BaseModel):
    id: UUID
    status: AssetStatus
    taken_at: Optional[UtcDatetime] = None
    thumb_url: Optional[str] = None
    medium_url: Optional[str] = None
    grid_url: Optional[str] = None
    preview_url: Optional[str] = None
    original_filename: Optional[str] = None
    metadata_warnings: List[str] = Field(default_factory=list)
    # Counts for the order if there is no capture date.
    created_at: Optional[UtcDatetime] = None
    width: Optional[int] = None
    height: Optional[int] = None
    is_preview: bool = False
    preview_order: Optional[int] = None
    basename: Optional[str] = None
    pair_id: Optional[UUID] = None
    pair_role: Optional[ImgType] = None
    paired_asset_id: Optional[UUID] = None
    paired_asset_type: Optional[ImgType] = None
    stack_primary_asset_id: Optional[UUID] = None
    rating: int = 0
    color_label: ColorLabel = ColorLabel.NONE
    picked: bool = False
    rejected: bool = False
    metadata_source_project_id: Optional[UUID] = None
    metadata_state: Optional[PhotoEdits] = None
    # Imported from a folder for finished photos, so it is no original.
    exported: bool = False
    # Quarters of a full turn that the photo was turned. Edits are for the turned photo.
    turn: int = 0
    # "phone" for photos that the backup of a phone sent.
    source: Optional[str] = None
    # Of a photo of a phone: photo, screenshot, document, note or received.
    kind: Optional[str] = None
    # A ThumbHash as text, shown until the picture is there.
    placeholder: Optional[str] = None


class StackedPhotos(BaseModel):
    asset_ids: list[UUID] = Field(min_length=1, max_length=5000)


class PhotoStack(BaseModel):
    """Photos of a project that lie on each other."""

    # The one on top.
    cover_id: UUID
    asset_ids: list[UUID]


class PhotoStackIn(PhotoStack):
    asset_ids: list[UUID] = Field(min_length=2, max_length=1000)

    @model_validator(mode="after")
    def cover_is_part_of_it(self):
        if self.cover_id not in self.asset_ids:
            raise ValueError("The photo on top must be one of the stack")
        if len(set(self.asset_ids)) < 2:
            raise ValueError("A stack needs two photos")
        return self


class MergeKind(str, Enum):
    HDR = "hdr"
    PANORAMA = "panorama"


class PanoramaShape(str, Enum):
    FLAT = "flat"
    CYLINDER = "cylinder"
    SPHERE = "sphere"


class PhotoMergeIn(BaseModel):
    kind: MergeKind
    asset_ids: list[UUID] = Field(min_length=2, max_length=40)
    #: Only for panoramas. The one that suits the photos if empty.
    shape: Optional[PanoramaShape] = None


class PhotoMergeCreate(PhotoMergeIn):
    #: Puts the photos on a stack, with the result on top.
    stack: bool = False


class PhotoMergeOut(BaseModel):
    asset_id: UUID


class AssetDerivativeOut(BaseModel):
    variant: str
    width: int
    height: int
    url: str


class AssetDetail(BaseModel):
    id: UUID
    status: AssetStatus
    original_filename: str
    mime: str
    size_bytes: int
    width: Optional[int]
    height: Optional[int]
    taken_at: Optional[UtcDatetime]
    storage_uri: Optional[str]
    sha256: Optional[str]
    reference_count: int
    queued_at: Optional[UtcDatetime]
    processing_started_at: Optional[UtcDatetime]
    completed_at: Optional[UtcDatetime]
    last_error: Optional[str]
    metadata_warnings: List[str] = Field(default_factory=list)
    thumb_url: Optional[str]
    preview_url: Optional[str]
    derivatives: List[AssetDerivativeOut] = Field(default_factory=list)
    metadata: Optional[Dict[str, Any]] = None
    title: Optional[str] = None
    description: Optional[str] = None
    keywords: List[str] = Field(default_factory=list)
    copyright: Optional[str] = None
    #: What the user knows about a photo on film, see `FilmData`.
    film: Optional[Dict[str, Any]] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    # Suggested, which the user has not decided yet.
    ai_rating: Optional[int] = None
    ai_pick: bool = False
    # A photo of a phone that the owner will hardly miss.
    ai_discard: bool = False
    # The user wants to keep it, so nothing is suggested.
    keep: bool = False
    rating: int = 0
    color_label: ColorLabel = ColorLabel.NONE
    picked: bool = False
    rejected: bool = False
    metadata_state: Optional["MetadataStateOut"] = None
    format: Optional[str] = None
    pixel_format: Optional[str] = None
    pixel_hash: Optional[str] = None
    # The folders the file was in when it was imported.
    folders: List[str] = Field(default_factory=list)
    exported: bool = False
    # As in the lists, see `AssetListItem`.
    source: Optional[str] = None
    kind: Optional[str] = None
    placeholder: Optional[str] = None


class AssetProjectUsage(BaseModel):
    project_id: UUID
    name: str
    cover_thumb: Optional[str] = None
    last_modified: Optional[UtcDatetime] = None


# Project-asset linking
class ProjectAssetsLinkIn(BaseModel):
    asset_ids: List[UUID]
    inheritance: Dict[UUID, Optional[UUID]] = Field(default_factory=dict)
    # Take over rating and edits of the project the photo was added to last.
    inherit_latest: bool = False


class ProjectAssetsLinkOut(BaseModel):
    linked: int
    duplicates: int
    items: List[AssetListItem]


class ProjectAssetPreviewUpdate(BaseModel):
    is_preview: bool
    make_primary: bool = False


class AssetInteractionUpdate(BaseModel):
    asset_ids: List[UUID] = Field(default_factory=list, min_length=1)
    rating: Optional[int] = Field(default=None, ge=0, le=5)
    # Only from the assistant: why it gave these stars.
    rating_reason: Optional[str] = Field(default=None, max_length=600)
    color_label: Optional[ColorLabel] = None
    picked: Optional[bool] = None
    rejected: Optional[bool] = None


class PhotosTurn(BaseModel):
    asset_ids: List[UUID] = Field(min_length=1, max_length=50)
    # Quarters of a full turn, clockwise.
    quarters: int = Field(ge=1, le=3)


class NamedPhoto(BaseModel):
    asset_id: UUID
    name: str


class BrokenPhoto(NamedPhoto):
    # Codes that say what is wrong.
    warnings: list[str]
    projects: list[UUID]


class ProcessingState(BaseModel):
    # False while imported photos wait without anybody working on them.
    running: bool
    # Anything but "connected" lets imports wait, although the worker runs.
    originals: LocationState
    # Uploaded photos of the user that are not ready yet.
    waiting: int
    # Photos of the user that are arriving, from any window or device.
    uploading: int = 0
    # Photos of the last days whose files are damaged.
    broken: list[BrokenPhoto] = Field(default_factory=list)


class OriginalsPlace(BaseModel):
    """Where the originals are, if somebody chose a place for them."""

    chosen: bool
    state: LocationState
    folder: Optional[str]


class PairSettings(BaseModel):
    # RAW and JPEG of the same shot are one photo, in the library and in projects.
    stack_pairs: bool


class UpdateCheckIn(BaseModel):
    enabled: bool


class UpdateCheck(UpdateCheckIn):
    #: Only if it is newer than this server.
    version: Optional[str] = None
    url: Optional[str] = None


class OwnerQuestions(BaseModel):
    """What the owner of the server should decide or know, once."""

    #: Whether the server may look for new versions.
    updates: bool
    #: With photos or the database, and other people of the computer can open them.
    open_folders: List[str] = Field(default_factory=list)


class NetworkAccess(BaseModel):
    # False if whoever set up the server decides about it.
    available: bool
    enabled: bool
    # What the user chose. It is closed, without any address, in other networks.
    scope: Optional[Literal["tailscale", "home"]] = None
    urls: List[str]


class NetworkAccessChange(BaseModel):
    enabled: bool
    # Only the encrypted network of Tailscale, or the network of this moment as well.
    scope: Literal["tailscale", "home"] = "tailscale"


class DatabasePlace(BaseModel):
    # False if whoever set up the server decides about it.
    available: bool
    folder: Optional[str] = None
    # Where the next start moves it.
    next_folder: Optional[str] = None
    # Why the last start could not move it.
    problem: Optional[str] = None


class DatabasePlaceChange(BaseModel):
    # None leaves the database where it is.
    folder: Optional[str] = Field(default=None, min_length=1, max_length=1000)


class WindowFolderOut(BaseModel):
    # Both None if the dialog was closed without a folder.
    id: Optional[str] = None
    name: Optional[str] = None


class WindowFile(BaseModel):
    folder: str = Field(max_length=100)
    # From the chosen folder on, with "/" on every system. Empty for the folder itself.
    path: str = Field(default="", max_length=4000)


class WindowFolderFile(BaseModel):
    name: str
    # None if the file cannot be read.
    size: Optional[int] = None
    modified: int


class WindowFolderContent(BaseModel):
    files: List[WindowFolderFile]
    folders: List[str]


class WindowFileChecksum(BaseModel):
    sha256: str


class WindowUpload(WindowFile):
    # Where to go on after a break.
    offset: Optional[int] = Field(default=None, ge=0)
    # Only so much of it, so that the page can say how far a long video is.
    length: Optional[int] = Field(default=None, gt=0)
    # Process the photo at once, without another request.
    finish: bool = False


class PhotosToCheck(BaseModel):
    # Each one takes up to a few seconds.
    asset_ids: List[UUID] = Field(min_length=1, max_length=8)


class PhotoToTurn(BaseModel):
    asset_id: UUID
    # Quarters of a full turn, clockwise, that make the photo upright.
    quarters: int


class TurnedPhoto(BaseModel):
    asset_id: UUID
    width: Optional[int]
    height: Optional[int]
    thumb_url: Optional[str] = None
    medium_url: Optional[str] = None
    grid_url: Optional[str] = None
    preview_url: Optional[str] = None


CameraTime = Annotated[
    datetime, Field(ge=datetime(1000, 1, 1), lt=datetime(9999, 1, 1))
]


class PhotoDateIn(BaseModel):
    asset_id: UUID
    taken_at: Optional[UtcDatetime] = None
    #: False if the date in the file may replace this one.
    chosen: bool = True


class PhotoDate(PhotoDateIn):
    previous: Optional[UtcDatetime] = None
    previous_chosen: bool = False


class PhotoDatesChange(BaseModel):
    """One of the four ways to change capture dates."""

    asset_ids: Optional[List[UUID]] = Field(None, min_length=1, max_length=20000)
    #: The same date for all, as the clock of the camera should have shown it.
    taken_at: Optional[CameraTime] = None
    shift_seconds: Optional[int] = Field(None, ge=-(10**11), le=10**11)
    from_file: bool = False
    #: A date for each photo, to undo a change.
    dates: Optional[List[PhotoDateIn]] = Field(None, min_length=1, max_length=40000)

    @model_validator(mode="after")
    def _one_way(self) -> "PhotoDatesChange":
        ways = [
            self.taken_at is not None,
            self.shift_seconds is not None,
            self.from_file,
            self.dates is not None,
        ]
        if sum(ways) != 1 or (self.dates is None) == (self.asset_ids is None):
            raise ValueError("Give either photos and one change, or dates.")
        return self


MAX_KEYWORD = 200
MAX_KEYWORDS = 1000


def _keyword_list(value: Any) -> Any:
    """Without empty and repeated ones, whatever their case is."""
    if not isinstance(value, list):
        return value
    words: dict[str, str] = {}
    for word in map(one_line, value):
        if not isinstance(word, str):
            return value
        if word:
            words.setdefault(word.casefold(), word)
    return list(words.values())


Keyword = Annotated[str, Field(max_length=MAX_KEYWORD)]
Keywords = Annotated[
    List[Keyword], BeforeValidator(_keyword_list), Field(max_length=MAX_KEYWORDS)
]


class PhotoTexts(BaseModel):
    """What is missing stays as it is. Empty texts replace those in the file, too."""

    # The lengths are those of IPTC, the oldest of the standards in the files.
    title: Optional[OneLine] = Field(None, max_length=64)
    caption: Optional[OneLine] = Field(None, max_length=2000)
    keywords: Optional[Keywords] = None
    copyright: Optional[OneLine] = Field(None, max_length=128)


class PhotoTextsOf(BaseModel):
    asset_id: UUID
    texts: PhotoTexts


class PhotoTextsChanged(PhotoTextsOf):
    previous: PhotoTexts


class PhotoTextsChange(PhotoTexts):
    """Either the same change for all photos, or what each photo had, to undo one."""

    asset_ids: Optional[List[UUID]] = Field(None, min_length=1, max_length=20000)
    add_keywords: Optional[Keywords] = None
    remove_keywords: Optional[Keywords] = None
    photos: Optional[List[PhotoTextsOf]] = Field(None, min_length=1, max_length=40000)

    @model_validator(mode="after")
    def _one_way(self) -> "PhotoTextsChange":
        changes = self.model_dump(exclude={"asset_ids", "photos"}, exclude_none=True)
        if (self.photos is None) == (self.asset_ids is None) or bool(changes) == bool(
            self.photos
        ):
            raise ValueError("Give either photos and changes, or the texts of photos.")
        return self


Aperture = Annotated[float, Field(gt=0, le=1000)]
FilmSpeed = Annotated[int, Field(ge=1, le=1_000_000)]
FrameNumber = Annotated[int, Field(ge=0, le=100_000)]


def _exposure_time(value: Any) -> Any:
    """In seconds, as it is on the dial of a camera: 1/125 or 0.5."""
    if not isinstance(value, str):
        return value
    if not value.strip():
        return ""
    text = value.replace(" ", "").rstrip('s"”').replace(",", ".")
    match = re.fullmatch(r"(\d{1,6}(?:\.\d{1,4})?)(?:/(\d{1,6}))?", text)
    if not match or not float(match[1]) or match[2] and not int(match[2]):
        raise ValueError("Give the exposure time in seconds, such as 1/125 or 0.5.")
    return text


class FilmData(BaseModel):
    """What a scan of film does not know about the photo. The names are those of the
    form. What is missing is unknown."""

    model_config = ConfigDict(extra="forbid")

    #: The film, such as Kodak Portra 400.
    stock: Optional[OneLine] = Field(None, max_length=100)
    #: Such as 35 mm or 6 × 7.
    format: Optional[OneLine] = Field(None, max_length=40)
    #: The speed the photo was exposed for.
    iso: Optional[FilmSpeed] = None
    camera: Optional[OneLine] = Field(None, max_length=100)
    lens: Optional[OneLine] = Field(None, max_length=100)
    aperture: Optional[Aperture] = None
    shutter: Annotated[Optional[str], BeforeValidator(_exposure_time)] = None
    roll: Optional[OneLine] = Field(None, max_length=60)
    frame: Optional[FrameNumber] = None
    #: How it was developed: process, developer, push or pull.
    process: Optional[OneLine] = Field(None, max_length=200)
    lab: Optional[OneLine] = Field(None, max_length=100)
    scanner: Optional[OneLine] = Field(None, max_length=100)

    def known(self) -> dict[str, Any]:
        """Without the fields that are missing or empty."""
        values = self.model_dump(exclude_none=True)
        return {name: value for name, value in values.items() if value != ""}


class FilmDataOf(BaseModel):
    asset_id: UUID
    film: FilmData


class FilmDataChanged(FilmDataOf):
    previous: FilmData


class FilmDataChange(BaseModel):
    """Either the same change for all photos, or what each photo had, to undo one."""

    asset_ids: Optional[List[UUID]] = Field(None, min_length=1, max_length=20000)
    #: Fields that are missing stay as they are. Empty ones and null are removed.
    film: Optional[FilmData] = None
    #: Numbers the frames in the order of the photos, beginning with this one.
    first_frame: Optional[FrameNumber] = None
    photos: Optional[List[FilmDataOf]] = Field(None, min_length=1, max_length=40000)

    @model_validator(mode="after")
    def _one_way(self) -> "FilmDataChange":
        changes = self.first_frame is not None or bool(
            self.film and self.film.model_fields_set
        )
        if (self.photos is None) == (self.asset_ids is None) or changes == bool(
            self.photos
        ):
            raise ValueError("Give either photos and changes, or the data of photos.")
        return self


Latitude = Annotated[float, Field(ge=-90, le=90)]
Longitude = Annotated[float, Field(ge=-180, le=180)]


class ChosenPlace(BaseModel):
    """Where the user says a photo was taken. Without values: nowhere."""

    latitude: Optional[Latitude] = None
    longitude: Optional[Longitude] = None

    @model_validator(mode="after")
    def _both(self) -> "ChosenPlace":
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("A place needs latitude and longitude.")
        return self


class PlaceOfPhoto(BaseModel):
    asset_id: UUID
    #: Null for the place in the file.
    place: Optional[ChosenPlace] = None


class PhotoPlaceChanged(PlaceOfPhoto):
    previous: Optional[ChosenPlace] = None


class GpsTrack(BaseModel):
    #: Seconds since 1970 (UTC), latitude and longitude.
    points: List[Tuple[float, Latitude, Longitude]] = Field(
        min_length=1, max_length=200_000
    )
    #: How far the clock of the camera was ahead of UTC.
    utc_offset_minutes: int = Field(0, ge=-24 * 60, le=24 * 60)
    #: Also photos that have a place already.
    replace: bool = False


class PhotoPlacesChange(BaseModel):
    """One of the four ways to change where photos were taken."""

    asset_ids: Optional[List[UUID]] = Field(None, min_length=1, max_length=20000)
    #: The same place for all.
    place: Optional[ChosenPlace] = None
    track: Optional[GpsTrack] = None
    from_file: bool = False
    #: A place for each photo, to undo a change.
    photos: Optional[List[PlaceOfPhoto]] = Field(None, min_length=1, max_length=40000)

    @model_validator(mode="after")
    def _one_way(self) -> "PhotoPlacesChange":
        ways = [self.place, self.track, self.from_file or None, self.photos]
        if sum(way is not None for way in ways) != 1 or (self.photos is None) == (
            self.asset_ids is None
        ):
            raise ValueError("Give either photos and one change, or places.")
        return self


class AssetInteractionUpdateOut(BaseModel):
    items: List[AssetListItem]


AssetDetail.model_rebuild()


class ImageHubSettings(BaseModel):
    metadata_inheritance: MetadataInheritanceMode = MetadataInheritanceMode.ASK


class ExportOutputFormat(str, Enum):
    JPEG = "JPEG"
    TIFF = "TIFF"
    PNG = "PNG"
    AVIF = "AVIF"


class ExportRawStrategy(str, Enum):
    RAW = "raw"
    DEVELOPED = "developed"


class ExportSizeMode(str, Enum):
    ORIGINAL = "original"
    RESIZE = "resize"


class ExportContactSheetFormat(str, Enum):
    JPEG = "JPEG"
    TIFF = "TIFF"
    PDF = "PDF"


class ExportJobStatus(str, Enum):
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class ExportSharpening(str, Enum):
    NONE = "none"
    LOW = "low"
    STANDARD = "standard"
    HIGH = "high"


class ExportWatermark(BaseModel):
    text: str = Field(min_length=1, max_length=100)
    place: Literal["top-left", "top-right", "center", "bottom-left", "bottom-right"] = (
        "bottom-right"
    )
    # Width as a part of the photo.
    size: float = Field(default=0.25, ge=0.05, le=1)
    opacity: float = Field(default=0.6, ge=0.1, le=1)
    tone: Literal["light", "dark"] = "light"

    @field_validator("text")
    @classmethod
    def _one_line(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("The watermark needs a text")
        return value


class ExportPrint(BaseModel):
    """Pages with photos, in millimetres."""

    paper: Literal["A3", "A4", "A5", "letter", "10x15", "13x18"] = "A4"
    landscape: bool = False
    per_page: Literal[1, 2, 4, 6, 9, 12, 20] = 1
    margin: float = Field(default=10, ge=0, le=30)
    gap: float = Field(default=5, ge=0, le=20)
    # The place is filled and the photo cut off, instead of shown as a whole.
    fill: bool = False
    # Photos are turned if they use the place better that way.
    turn: bool = True
    caption: Literal["none", "name", "title"] = "none"


HexColor = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]


class _CreationPlace(BaseModel):
    """A place on a page, in its unit. Parts of it can lie outside of the page."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    x: float = Field(ge=-20_000, le=20_000)
    y: float = Field(ge=-20_000, le=20_000)
    width: float = Field(ge=1, le=20_000)
    height: float = Field(ge=1, le=20_000)


class CreationPhoto(_CreationPlace):
    type: Literal["photo"] = "photo"
    asset_id: UUID
    # The place is filled and the photo cut off, instead of shown as a whole.
    fill: bool = True
    # Which part is shown if the place is filled: 0 is left or top, 1 right or bottom.
    focus_x: float = Field(default=0.5, ge=0, le=1)
    focus_y: float = Field(default=0.5, ge=0, le=1)
    zoom: float = Field(default=1, ge=1, le=8)
    # Only for a video in a film: the second it begins with, and how loud it is.
    start: float = Field(default=0, ge=0, le=86_400)
    volume: float = Field(default=1, ge=0, le=1)


class CreationText(_CreationPlace):
    type: Literal["text"] = "text"
    # Lines only break where the user breaks them, so they are the same everywhere.
    text: str = Field(max_length=2000)
    # Height of the letters, in the unit of the page.
    size: float = Field(ge=1, le=2000)
    color: HexColor = "#1f1e1b"
    align: Literal["left", "center", "right"] = "left"


class CreationPage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    background: HexColor = "#ffffff"
    # The last one is on top.
    items: list[
        Annotated[Union[CreationPhoto, CreationText], Field(discriminator="type")]
    ] = Field(default_factory=list, max_length=60)
    # In a film. Without it, the page is shown as long as the others.
    seconds: Optional[float] = Field(default=None, ge=1, le=60)


class CreationMusic(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    sound_id: UUID
    # The second it begins with.
    start: float = Field(default=0, ge=0, le=86_400)
    volume: float = Field(default=0.8, ge=0, le=1)


class CreationFilm(BaseModel):
    """How the pages follow each other in a film."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    # For each page, with its transition.
    seconds: float = Field(default=4, ge=1, le=60)
    transition: Literal["none", "fade"] = "fade"
    # The pages become slowly larger or smaller.
    motion: bool = True
    # Is played again if the film is longer.
    music: Optional[CreationMusic] = None


class CreationSize(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    width: float
    height: float
    unit: Literal["mm", "px"]

    @model_validator(mode="after")
    def _possible(self) -> "CreationSize":
        least, most = (20, 1200) if self.unit == "mm" else (100, 7100)
        if not all(least <= edge <= most for edge in (self.width, self.height)):
            raise ValueError(f"A page needs {least} to {most} {self.unit}")
        return self


class CreationDocument(BaseModel):
    """What a draft looks like. All positions are final, so every device draws the same."""

    model_config = ConfigDict(extra="forbid")

    version: Literal[1] = 1
    size: CreationSize
    pages: list[CreationPage] = Field(min_length=1, max_length=100)
    # Set if the draft is a film.
    film: Optional[CreationFilm] = None


CreationFormat = Literal["JPEG", "PNG", "PDF", "MP4"]
CreationTitle = Annotated[OneLine, Field(min_length=1, max_length=120)]


class CreationIn(BaseModel):
    kind: Literal["collage", "post", "film", "book"]
    title: CreationTitle
    project_id: Optional[UUID] = None
    document: CreationDocument


class CreationChange(BaseModel):
    # That of the draft which was changed.
    revision: int
    title: CreationTitle
    document: CreationDocument


class CreationExportIn(BaseModel):
    format: CreationFormat = "JPEG"
    # More paper around each page in millimetres, which the printer cuts off.
    bleed: float = Field(default=0, ge=0, le=20)
    # Only this page, counted from 1. For devices that can do little with an archive.
    page: Optional[int] = Field(default=None, ge=1)


class CreationExport(BaseModel):
    title: str
    format: CreationFormat
    document: CreationDocument


class CreationJob(BaseModel):
    job_id: UUID


# What {…} in the name of an exported file can stand for.
EXPORT_NAME_PARTS = ("name", "number", "date", "time", "project", "camera")


class ExportJobSettings(BaseModel):
    output_format: ExportOutputFormat = ExportOutputFormat.JPEG
    raw_handling: ExportRawStrategy = ExportRawStrategy.DEVELOPED
    size_mode: ExportSizeMode = ExportSizeMode.ORIGINAL
    long_edge: Optional[int] = Field(default=None, ge=32, le=50_000)
    jpeg_quality: Optional[int] = Field(default=90, ge=10, le=100)
    contact_sheet_enabled: bool = False
    contact_sheet_format: ExportContactSheetFormat = ExportContactSheetFormat.PDF
    include_location: bool = False
    # Otherwise the photos are exported as they were taken.
    include_edits: bool = True
    # Like "{date}-{number}". Without it, files keep the names of the originals.
    name_pattern: Optional[str] = Field(default=None, max_length=120)
    # The first {number}, for clients that export photos one by one.
    first_number: int = Field(default=1, ge=1, le=1_000_000)
    sharpening: ExportSharpening = ExportSharpening.NONE
    watermark: Optional[ExportWatermark] = None
    # The largest JPEG in KB. The quality is lowered as far as necessary.
    max_file_kb: Optional[int] = Field(default=None, ge=50, le=100_000)
    # One PDF with pages to print, instead of the photos. Their format and size follow.
    print_pages: Optional[ExportPrint] = None
    # The pages of a draft instead of the photos. Only set by the server.
    creation: Optional[CreationExport] = None
    # Into the folder `arciva-exports` of the storage at home, once it is finished.
    to_home: bool = False

    @field_validator("name_pattern")
    @classmethod
    def known_name_parts(cls, value: Optional[str]) -> Optional[str]:
        value = (value or "").strip()
        for part in re.findall(r"\{([^{}]*)\}", value):
            if part not in EXPORT_NAME_PARTS:
                raise ValueError(
                    f"{{{part}}} is unknown. Possible: "
                    + ", ".join(f"{{{name}}}" for name in EXPORT_NAME_PARTS)
                )
        return value or None

    @model_validator(mode="after")
    def validate_resize(self):
        if self.size_mode == ExportSizeMode.RESIZE and not self.long_edge:
            raise ValueError("long_edge required when size_mode=resize")
        return self

    @field_validator("jpeg_quality")
    @classmethod
    def clamp_jpeg_quality(cls, value, info):
        if value is None:
            return 90
        return value


class ExportJobCreate(BaseModel):
    # Without a project, any photos of the user, with the edits they have in the
    # project they were added to last.
    project_id: Optional[UUID] = None
    photo_ids: List[UUID] = Field(
        default_factory=list, min_length=1, max_length=100_000
    )
    settings: ExportJobSettings


class ExportJobOut(BaseModel):
    id: UUID
    project_id: Optional[UUID] = None
    status: ExportJobStatus
    progress: int
    total_photos: int
    exported_files: int
    download_url: Optional[str] = None
    artifact_filename: Optional[str] = None
    error_message: Optional[str] = None
    # Names of photos that could not be read and are missing in the export.
    skipped: list[str] = Field(default_factory=list)
    home_state: Optional[Literal["waiting", "done"]] = None
    created_at: UtcDatetime
    started_at: Optional[UtcDatetime]
    finished_at: Optional[UtcDatetime]
    settings: ExportJobSettings


class CreationAsset(BaseModel):
    """A photo in a draft, with the edits that it has there."""

    id: UUID
    name: str
    raw: bool
    video: bool
    width: Optional[int]
    height: Optional[int]
    thumb_url: Optional[str]
    medium_url: Optional[str]
    grid_url: Optional[str]
    preview_url: Optional[str]
    edits: Optional[dict[str, Any]]


class SoundOut(BaseModel):
    """Music that a user has uploaded for films."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    artist: Optional[str]
    seconds: float
    size_bytes: int
    created_at: UtcDatetime


class _CreationInfo(BaseModel):
    id: UUID
    kind: str
    title: str
    project_id: Optional[UUID]
    revision: int
    created_at: UtcDatetime
    updated_at: UtcDatetime


class CreationSummary(_CreationInfo):
    size: CreationSize
    page_count: int
    photo_count: int
    first_page: CreationPage
    # Small pictures for the first page.
    thumbs: dict[UUID, Optional[str]]


class CreationOut(_CreationInfo):
    document: CreationDocument
    photos: list[CreationAsset]
    # Photos that are in the trash or deleted.
    missing: list[UUID]


class StorageSpace(BaseModel):
    """The disk with the photos. All accounts share it."""

    total_bytes: int
    used_bytes: int
    free_bytes: int
    # What one of the latest photos of the user takes on average, with its previews.
    # None without photos.
    photo_bytes: Optional[int]
    # About how many more photos of this size fit.
    photos_left: Optional[int]


class OriginalsSize(BaseModel):
    photos: int
    bytes: int


class HubAssetProjectRef(BaseModel):
    project_id: UUID
    title: str
    linked_at: UtcDatetime
    metadata_state: Optional[MetadataStateOut] = None


class HubAsset(BaseModel):
    asset_id: UUID
    original_filename: Optional[str] = None
    type: Literal["JPEG", "RAW", "VIDEO"]
    exported: bool = False
    # The file could not be read, so there is no picture of it.
    broken: bool = False
    width: Optional[int]
    height: Optional[int]
    camera_model: Optional[str] = None
    created_at: UtcDatetime
    taken_at: Optional[UtcDatetime] = None
    thumb_url: Optional[str] = None
    medium_url: Optional[str] = None
    grid_url: Optional[str] = None
    preview_url: Optional[str] = None
    is_paired: bool = False
    pair_id: Optional[str] = None
    ai_rating: Optional[int] = None
    ai_pick: bool = False
    # A photo of a phone that the owner will hardly miss.
    ai_discard: bool = False
    rating: int = 0
    label: ColorLabel = ColorLabel.NONE
    projects: List[HubAssetProjectRef] = Field(default_factory=list)
    pair_asset_id: Optional[UUID] = None  # Legacy/Internal use
    # "phone" for photos that the backup of a phone sent.
    source: Optional[str] = None
    # Of a photo of a phone: photo, screenshot, document, note or received.
    kind: Optional[str] = None
    # A ThumbHash as text, shown until the picture is there.
    placeholder: Optional[str] = None


class HubProjectSummary(BaseModel):
    project_id: UUID
    title: str
    asset_count: int
    last_linked_at: Optional[UtcDatetime] = None


class HubDateSummary(BaseModel):
    date: str
    asset_count: int


class ImageHubDateBucket(BaseModel):
    key: str
    year: int
    month: Optional[int] = None
    day: Optional[int] = None
    label: str
    asset_count: int


class ImageHubProject(BaseModel):
    project_id: UUID
    name: str
    cover_thumb: Optional[str] = None
    asset_count: int
    updated_at: Optional[UtcDatetime] = None


class ImageHubProjectListResponse(BaseModel):
    projects: List[ImageHubProject]
    next_cursor: Optional[str] = None


class SimilarShot(BaseModel):
    asset: HubAsset
    #: The RAW and the JPEG file, if there are both.
    asset_ids: List[UUID]


class SimilarPhotosGroup(BaseModel):
    shots: List[SimilarShot]
    #: The photo that is probably worth keeping.
    best_asset_id: UUID


class SimilarPhotos(BaseModel):
    groups: List[SimilarPhotosGroup]
    #: Including the groups that are not in this answer.
    total: int


class KeepSimilar(BaseModel):
    """All files of a group, also the RAW files."""

    asset_ids: List[UUID] = Field(..., min_length=2, max_length=1000)
    #: False shows the group again.
    kept: bool = True


class ImageHubFacet(BaseModel):
    name: str
    asset_count: int


class ThingFacet(ImageHubFacet):
    #: For the filter `things`.
    key: str


class ImageHubFacets(BaseModel):
    cameras: List[ImageHubFacet]
    lenses: List[ImageHubFacet]
    #: Kinds of things the recognition found in the photos.
    things: List[ThingFacet]


class RecognitionState(BaseModel):
    things: bool
    people: bool
    #: Why the photos wait.
    problem: Optional[str]
    #: Photos nobody asked about, and those by the state of their analysis.
    new: int
    waiting: int
    done: int
    failed: int


class RecognitionSwitch(BaseModel):
    """What is turned off is deleted, also the names."""

    things: bool
    people: bool


ThingBox = Tuple[float, float, float, float]
SubjectName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=80),
]


class SubjectRef(BaseModel):
    id: UUID
    #: Empty for a group nobody has named yet.
    name: Optional[str]


class ThingOut(BaseModel):
    id: UUID
    kind: Literal["person", "animal", "thing"]
    #: What it is, such as "Bicycle". Empty if the user marked it.
    label: Optional[str]
    #: Left, top, width and height, as fractions of the upright photo.
    box: ThingBox
    has_face: bool
    marked: bool
    subject: Optional[SubjectRef]
    #: The user said so. Otherwise it is a guess.
    confirmed: bool


class PhotoThings(BaseModel):
    """`status` is that of the analysis, or null if nobody asked for it."""

    status: Optional[Literal["waiting", "done", "failed"]]
    things: List[ThingOut]


class MarkThing(BaseModel):
    """Either a place on the thing, whose outline is then found, or a box around it."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["person", "thing"] = "thing"
    x: Optional[float] = Field(None, ge=0, le=1)
    y: Optional[float] = Field(None, ge=0, le=1)
    box: Optional[ThingBox] = None

    @model_validator(mode="after")
    def _one_of_both(self) -> "MarkThing":
        point = self.x is not None and self.y is not None
        if point == (self.box is not None):
            raise ValueError("Send either x and y, or box")
        if self.box:
            left, top, width, height = self.box
            if min(left, top) < 0 or min(width, height) < 0.01:
                raise ValueError("The box is too small or outside of the photo")
            if left + width > 1.001 or top + height > 1.001:
                raise ValueError("The box is outside of the photo")
        return self


class ThingMatch(BaseModel):
    thing_id: UUID
    asset: HubAsset
    #: The user said that it is the same.
    confirmed: bool
    #: Probably the same, or only similar.
    probable: bool


class ThingMatches(BaseModel):
    subject: Optional[SubjectRef]
    matches: List[ThingMatch]


class ThingAnswers(BaseModel):
    """Which others are the same as this one, and which are not."""

    same: List[UUID] = Field(default=[], max_length=500)
    different: List[UUID] = Field(default=[], max_length=500)


class NameIn(BaseModel):
    name: SubjectName


class SubjectOut(SubjectRef):
    kind: Literal["person", "animal", "thing"]
    hidden: bool
    asset_count: int
    #: The one that shows it best, for `/v1/things/{id}/picture`.
    cover_thing_id: Optional[UUID]


class SubjectChange(BaseModel):
    name: Optional[SubjectName] = None
    hidden: Optional[bool] = None


class ImageHubFolder(BaseModel):
    path: str
    # Including the folders below.
    asset_count: int
    exported: bool


class PhotoPlace(BaseModel):
    latitude: float
    longitude: float
    asset_count: int


class MapTiles(BaseModel):
    url: str
    attribution: str


class PhotoPlaces(BaseModel):
    places: List[PhotoPlace]
    #: The map in detail, if the server has one.
    tiles: Optional[MapTiles] = None


class ImageHubAssetsPage(BaseModel):
    assets: List[HubAsset]
    total: int
    next_cursor: Optional[str] = None
    buckets: Optional[List[ImageHubDateBucket]] = None


class CompactPhotoList(BaseModel):
    """Thousands of photos with only what a grid needs before it shows them.

    Each text is a Base64 encoded row of numbers, little-endian, with one entry for each
    photo unless it says otherwise.
    """

    total: int = Field(..., description="Photos in the whole list")
    count: int = Field(..., description="Photos in this answer")
    ids: str = Field(..., description="16 bytes each")
    times: str = Field(
        ...,
        description="Milliseconds since 1970, float64: the capture date as the camera"
        " showed it, or the import date in UTC",
    )
    kinds: str = Field(
        ...,
        description="One byte: 0 JPEG, 1 RAW, 2 video, and 4 more if the time is that"
        " of the import",
    )
    paired: str = Field(..., description="Positions of photos of a pair, uint32")
    pairs: str = Field(..., description="The pairs of these photos, 16 bytes each")
    members: str = Field(
        ..., description="Positions of the photos in the project `member_of`, uint32"
    )


class PhotoChanges(BaseModel):
    until: UtcDatetime = Field(..., description="`since` of the next request")
    complete: bool = Field(..., description="False if everything has to be loaded")
    processing: int = Field(..., description="Photos of the user in the import")
    developing: int = Field(
        ..., description="RAW photos shown with the picture of the camera so far"
    )


class ImageHubChanges(PhotoChanges):
    ids: List[UUID] = Field(..., description="Also those of deleted photos")
    import_state: ProcessingState = Field(..., description="Like `GET /v1/processing`")
    ai: Optional[AiState] = Field(
        None, description="Like `GET /v1/ai`, while the assistant looks at photos"
    )


class ProjectChanges(PhotoChanges):
    total: int = Field(..., description="All photos in the project")
    items: List[AssetListItem]


class PhotoIds(BaseModel):
    asset_ids: List[UUID] = Field(..., min_length=1)


class SourceChange(PhotoIds):
    # Null says nothing about the photos, as before anybody marked them.
    source: Optional[PhotoSource]


class SourceChanged(BaseModel):
    # What each photo had, to take the change back.
    before: Dict[UUID, Optional[PhotoSource]]


class KindChange(PhotoIds):
    # Null lets Arciva find it out again.
    kind: Optional[PhotoKind]
    # Only to take a change back: who had said it before. The others find it out again.
    by: Optional[Literal["ai", "user"]] = None


class KeepChange(PhotoIds):
    keep: bool = True


class KeepChanged(BaseModel):
    # Also the other files of pairs. To take the change back.
    changed: List[UUID]


class SortOutGroup(BaseModel):
    photos: int
    bytes: int


class SortOut(BaseModel):
    """The photos of a phone, for a tidy-up."""

    everything: SortOutGroup
    # What the AI suggests to delete, and the photos of each kind.
    suggested: SortOutGroup
    kinds: Dict[PhotoKind, SortOutGroup]
    # Nobody knows whether these are from the phone, so they are not in `everything`.
    unknown: SortOutGroup


class KindBefore(BaseModel):
    kind: Optional[PhotoKind]
    by: Optional[KindBy]


class KindChanged(BaseModel):
    # What each photo had, to take the change back.
    before: Dict[UUID, KindBefore]


class KindsState(BaseModel):
    # Photos of a phone from before there were kinds.
    unsorted: int
    # Without the recognition of things, nobody finds documents and notes.
    finds_documents: bool


class TrashDelete(BaseModel):
    asset_ids: List[UUID] = Field(default_factory=list)
    all: bool = False


class PhotosChanged(BaseModel):
    changed: int


class TrashPage(BaseModel):
    assets: List[HubAsset]
    total: int
    next_cursor: Optional[str] = None
    retention_days: int


class ImageHubAssetStatus(BaseModel):
    already_linked: bool
    other_projects: List[str]


class ImageHubAssetsResponse(BaseModel):
    # Deprecated/Legacy support
    assets: List[HubAsset]
    projects: List[HubProjectSummary]
    dates: List[HubDateSummary]


# Quick-Fix Adjustments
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


class GrainSettings(BaseModel):
    amount: Amount = 0.0
    size: Literal["fine", "medium", "coarse"] = "medium"


class GeometrySettings(BaseModel):
    vertical: Amount = 0.0
    horizontal: Amount = 0.0
    flipVertical: bool = False
    flipHorizontal: bool = False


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


#: A place in a photo before geometry and crop, as fractions of its width and height.
#: A mask may begin or end outside of the photo.
Coordinate = Annotated[float, Field(ge=-10, le=10, allow_inf_nan=False)]
Position = Tuple[Coordinate, Coordinate]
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


class FilmAnalysisRequest(BaseModel):
    asset_ids: List[UUID] = Field(..., min_length=1, max_length=100)
    #: What is on the scans. Found out for each photo if empty.
    kind: Optional[Literal["color", "bw", "slide"]] = None


class FilmAnalysis(BaseModel):
    """Values that develop a scan."""

    kind: Literal["color", "bw", "slide"]
    black: Triple
    white: Triple
    brightness: float
    temperature: float
    tint: float
    #: The picture without the holder and the edge of the film.
    crop: Optional[CropSettings] = None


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
    #: Repairs of single places, applied before everything else.
    retouch: Optional[List[RetouchStep]] = Field(default=None, max_length=500)
    #: Adjustments of parts of the photo, the lowest layer first.
    layers: Optional[List[Layer]] = Field(default=None, max_length=MAX_LAYERS)

    def image_names(self) -> set[str]:
        """Files from services/edit_images.py that are needed to show the photo."""
        parts = [part for layer in self.layers or [] for part in layer.mask]
        steps = [*parts, *(self.retouch or [])]
        return {step.image for step in steps if isinstance(step, (ImageMask, Patch))}


class QuickFixItem(BaseModel):
    asset_id: UUID
    adjustments: QuickFixAdjustments
    # How long ago the edits were made, for a device that could not send them at once.
    # They do not replace what was changed since then.
    age_seconds: Optional[float] = Field(default=None, ge=0, le=10_000_000)


class QuickFixBatch(BaseModel):
    items: List[QuickFixItem] = Field(min_length=1, max_length=100)


class QuickFixRefused(BaseModel):
    asset_id: UUID
    reason: str


class QuickFixBatchOut(BaseModel):
    #: The saved photos as they are now.
    items: List[AssetListItem]
    refused: List[QuickFixRefused]


class EditImageOut(BaseModel):
    name: str


class ObjectPoint(BaseModel):
    """A place in the upright photo, as fractions of its width and height."""

    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    #: If the place belongs to the object.
    keep: bool = True


class FindObjectIn(BaseModel):
    points: list[ObjectPoint] = Field(min_length=1, max_length=40)


class FoundObjectOut(BaseModel):
    """Three answers: a part of the object, more of it, and the whole."""

    scores: list[float]
    #: Base64 of 256 x 256 values for the whole photo. The edge is at 127.5.
    masks: list[str]


class DustSpot(BaseModel):
    #: From 0 to 1.
    confidence: float
    #: What covers it.
    repair: Repair


class FoundDustOut(BaseModel):
    #: The most certain ones first.
    spots: list[DustSpot]


#: A place in the upright photo before its crop, as fractions of width and height.
Place = Tuple[Share, Share]


def _is_box(value: Tuple[float, float, float, float]) -> Tuple[float, ...]:
    if value[0] >= value[2] or value[1] >= value[3]:
        raise ValueError("Give left, top, right and bottom")
    return value


#: Left, top, right and bottom.
PhotoBox = Annotated[Tuple[Share, Share, Share, Share], AfterValidator(_is_box)]


class ObjectSelection(BaseModel):
    """What is at some places or in a box, with its exact edge."""

    type: Literal["object"]
    points: List[Place] = Field(default_factory=list, max_length=20)
    not_points: List[Place] = Field(default_factory=list, max_length=20)
    box: Optional[PhotoBox] = None

    @model_validator(mode="after")
    def _says_where(self) -> "ObjectSelection":
        if not self.points and not self.box:
            raise ValueError("An object needs points or a box")
        return self


class SkySelection(BaseModel):
    type: Literal["sky"]


class OutlineSelection(BaseModel):
    """The inside of a line that somebody drew roughly."""

    type: Literal["outline"]
    points: List[Place] = Field(min_length=3, max_length=200)


class BrushSelection(BaseModel):
    """What was painted roughly, fitted to the edges in the photo."""

    type: Literal["brush"]
    strokes: Strokes


SelectionIn = Annotated[
    Union[ObjectSelection, SkySelection, OutlineSelection, BrushSelection],
    Field(discriminator="type"),
]


class SelectionOut(BaseModel):
    #: Name of the mask, for an `ImageMask`.
    image: str
    #: The share of the photo it covers.
    covered: float


class MaskViewIn(BaseModel):
    mask: List[MaskPart] = Field(min_length=1, max_length=20)
    #: What to show of the photo.
    part: PhotoBox = (0.0, 0.0, 1.0, 1.0)
    #: Long edge of the answer in pixels.
    size: int = Field(default=768, ge=64, le=1536)


class CameraProfileOut(BaseModel):
    id: str
    name: str
    description: str
    #: Made from photos of such cameras, not from what the maker says about the look.
    measured: bool
    #: Whether the camera of the photo has this look itself.
    in_camera: bool


class PhotoProfilesOut(BaseModel):
    #: Not for RAW files whose compression cannot be read, and not for other photos.
    available: bool
    #: False if the camera is so new that the colors of a similar one are used.
    colors_known: bool = True
    camera: Optional[str] = None
    #: The look the camera was set to.
    used: Optional[str] = None
    #: The standard comes first.
    profiles: List[CameraProfileOut]


ChartEdition = Literal["current", "before2014"]
_Number = Annotated[float, Field(allow_inf_nan=False, ge=-1000, le=1000)]
ChartColor = Tuple[_Number, _Number, _Number]
ChartColors = Annotated[List[ChartColor], Field(min_length=24, max_length=24)]
PatchesUsed = Annotated[List[bool], Field(min_length=24, max_length=24)]


class ColorChartIn(BaseModel):
    """Looks for a ColorChecker Classic in a photo."""

    #: The colors changed in November 2014.
    edition: ChartEdition = "current"
    #: The outer corners of the 24 patches in the upright photo, clockwise from dark
    #: skin, if the user knows better where the chart is.
    corners: Optional[Tuple[Place, Place, Place, Place]] = None
    #: Look for a small chart, which takes longer.
    closer: bool = False
    #: "camera" for what the sensor saw, "picture" for the finished photo, for example a
    #: scan of film.
    role: Literal["camera", "picture"] = "camera"
    #: Develops the scan of a negative first.
    film: Optional[FilmSettings] = None


class ChartWarning(BaseModel):
    kind: Literal[
        "too-bright", "too-dark", "too-small", "uneven", "reflections", "covered"
    ]
    #: Which ones, from 0 for dark skin.
    patches: List[int] = Field(default_factory=list)
    stops: Optional[float] = None


class ChartReading(BaseModel):
    """The patches of a chart. All lists begin with dark skin."""

    #: Linear Rec. 2020 as in the photo.
    colors: List[ChartColor]
    #: Linear Rec. 2020 with calibration and white balance, as bright as the chart.
    calibrated: List[ChartColor]
    #: False for patches that are covered or too bright.
    used: List[bool]
    #: Shares of the other two channels, see `CalibrationLight`.
    matrix: List[float]
    #: Differences to the chart as CIEDE2000, None for patches that were not used.
    differences: List[Optional[float]]
    average: float
    worst: float
    #: The average with the white balance alone.
    before: float
    warnings: List[ChartWarning]
    #: Encoded sRGB, to show the chart as it should be, as it is, and calibrated.
    shown_wanted: List[ChartColor]
    shown_measured: List[ChartColor]
    shown_calibrated: List[ChartColor]


class ColorChartOut(BaseModel):
    #: Why no chart was found. "other-chart": there is one of another kind.
    miss: Optional[Literal["nothing", "other-chart"]] = None
    corners: Optional[List[Tuple[float, float]]] = None
    #: None if there is no chart, or the corners do not fit one.
    reading: Optional[ChartReading] = None
    #: Whether it was read in a RAW file. Only these can calibrate a camera.
    raw: bool
    camera: Optional[str] = None
    #: Of the light on the chart, in kelvin.
    kelvin: Optional[float] = None
    #: For `Development.neutral`.
    neutral: Optional[ChartColor] = None
    #: For `CalibrationDocument`.
    from_xyz: Optional[List[ChartColor]] = None
    to_rec2020: Optional[List[ChartColor]] = None


class SavedLight(CalibrationLight):
    label: Optional[Annotated[str, Field(max_length=60)]] = None
    edition: ChartEdition = "current"
    average: Optional[float] = Field(default=None, ge=0, le=1000)
    worst: Optional[float] = Field(default=None, ge=0, le=1000)
    before: Optional[float] = Field(default=None, ge=0, le=1000)


_ThreeRows = Annotated[List[ChartColor], Field(min_length=3, max_length=3)]


class CalibrationDocument(BaseModel):
    lights: List[SavedLight] = Field(min_length=1, max_length=8)
    #: How the RAW reader sees the camera, for camera profiles of other programs.
    from_xyz: Optional[_ThreeRows] = None
    to_rec2020: Optional[_ThreeRows] = None


class ChartPair(BaseModel):
    """The same chart in the same light, once by the camera and once on film."""

    #: Linear Rec. 2020, `ChartReading.calibrated` of the camera.
    camera: Optional[ChartColors] = None
    #: Linear Rec. 2020, `ChartReading.colors` of the finished picture.
    picture: Optional[ChartColors] = None
    #: False for patches that are covered or too bright.
    camera_used: PatchesUsed = Field(default_factory=lambda: [True] * 24)
    picture_used: PatchesUsed = Field(default_factory=lambda: [True] * 24)
    #: The photos, to find them again.
    camera_photo: Optional[UUID] = None
    picture_photo: Optional[UUID] = None


class FilmDocument(BaseModel):
    """A profile of a film. Without `look`, it is not finished yet."""

    film: Annotated[str, Field(max_length=80)] = ""
    light: Annotated[str, Field(max_length=80)] = ""
    #: "raw" profiles develop RAW photos. "picture" compares finished pictures, and is
    #: only useful as a lookup table.
    source: Literal["raw", "picture"] = "raw"
    charts: List[ChartPair] = Field(default_factory=list, max_length=30)
    look: Optional[LookValues] = None
    #: How many stops brighter the film was exposed than the camera.
    exposure: float = Field(default=0.0, ge=-12, le=12)
    color: bool = True
    average: Optional[float] = Field(default=None, ge=0, le=1000)
    worst: Optional[float] = Field(default=None, ge=0, le=1000)
    before: Optional[float] = Field(default=None, ge=0, le=1000)


class FilmFitIn(BaseModel):
    charts: List[ChartPair] = Field(min_length=1, max_length=30)
    source: Literal["raw", "picture"] = "raw"
    #: Whether the film has colors. Found out if missing.
    color: Optional[bool] = None


class FilmFitOut(BaseModel):
    look: LookValues
    color: bool
    average: float
    worst: float
    #: With the standard profile instead.
    before: float
    #: Of each chart, relative to what the camera saw.
    exposures: List[float]
    exposure: float
    #: Encoded sRGB per chart and used patch: the film, and what the profile makes.
    wanted: List[List[ChartColor]]
    shown: List[List[ChartColor]]


class ColorProfileIn(BaseModel):
    name: ProfileName
    kind: Literal["calibration", "film"]
    camera: Optional[str] = Field(default=None, max_length=200)
    calibration: Optional[CalibrationDocument] = None
    film: Optional[FilmDocument] = None

    @model_validator(mode="after")
    def _has_its_document(self) -> "ColorProfileIn":
        wanted, other = self.calibration, self.film
        if self.kind == "film":
            wanted, other = other, wanted
        if wanted is None or other is not None:
            raise ValueError("Give the document of this kind of profile")
        return self


class ColorProfilePatch(BaseModel):
    name: Optional[ProfileName] = None
    calibration: Optional[CalibrationDocument] = None
    film: Optional[FilmDocument] = None


class ColorProfileOut(BaseModel):
    id: UUID
    name: str
    kind: Literal["calibration", "film"]
    camera: Optional[str] = None
    calibration: Optional[CalibrationDocument] = None
    film: Optional[FilmDocument] = None
    created_at: datetime


class LookupTableOut(BaseModel):
    id: UUID
    name: str
    #: For `LookupTableSettings.externalId`.
    content: str
    source: Literal["file", "edits", "film"]
    created_at: datetime


class LookupTableOfEdits(BaseModel):
    name: ProfileName
    adjustments: QuickFixAdjustments


class LookupTableName(BaseModel):
    name: ProfileName


class PhotoRegionIn(BaseModel):
    """A part of a photo, as fractions of the finished photo."""

    adjustments: Optional[QuickFixAdjustments] = None
    x: float = Field(ge=0, lt=1)
    y: float = Field(ge=0, lt=1)
    width: float = Field(gt=0, le=1)
    height: float = Field(gt=0, le=1)
    #: How wide the whole photo is on the screen, in pixels of the screen.
    photo_width: int = Field(ge=1, le=65_535)


class LookAdjustments(QuickFixAdjustments):
    """Film, crop, geometry, distortion and repairs depend on the single photo, and so
    do layers whose mask was painted or found in it."""

    @model_validator(mode="before")
    @classmethod
    def _drop_framing(cls, value: Any) -> Any:
        if not isinstance(value, dict):
            return value
        framing = {"film", "crop", "geometry", "distortion", "retouch"}
        # And these on the camera and the light.
        framing |= {"calibration", "neutral"}
        return {key: item for key, item in value.items() if key not in framing}

    @field_validator("layers")
    @classmethod
    def _drop_drawn_layers(cls, value: Optional[List[Layer]]) -> Optional[List[Layer]]:
        return [x for x in value or [] if not is_drawn(x.model_dump())] or None


class LookIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    adjustments: LookAdjustments

    @field_validator("name", mode="before")
    @classmethod
    def _strip_name(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("adjustments")
    @classmethod
    def _not_empty(cls, value: LookAdjustments) -> LookAdjustments:
        if not value.model_dump(exclude_none=True):
            raise ValueError("A look needs at least one adjustment")
        return value


class LookOut(BaseModel):
    id: UUID
    name: str
    adjustments: dict[str, Any]


Names = Annotated[
    List[Annotated[str, Field(max_length=255)]], Field(min_length=1, max_length=50)
]


class MapArea(BaseModel):
    """A part of the map. West is greater than east if it crosses the date line."""

    model_config = ConfigDict(extra="forbid")

    south: float = Field(..., ge=-90, le=90)
    west: float = Field(..., ge=-180, le=180)
    north: float = Field(..., ge=-90, le=90)
    east: float = Field(..., ge=-180, le=180)


def _is_storable(text: str) -> str:
    # PostgreSQL refuses this character, with an error of the server.
    if "\0" in text:
        raise ValueError("Text must not contain a null character")
    return text


_FilterText = Annotated[str, AfterValidator(_is_storable)]


class LibraryFilters(BaseModel):
    """The kinds of values in ``filters`` of the library.

    What else is wrong with a value is told where it becomes a condition.
    """

    search: Optional[_FilterText] = None
    # The assistant does not find photos by a description that it may not read.
    reader: Optional[Literal["assistant"]] = None
    types: Optional[List[str]] = None
    ratings: Optional[List[Annotated[int, Field(ge=0, le=5)]]] = None
    # "user": only stars the user has given, and not those the AI suggests.
    ratedBy: Optional[Literal["user"]] = None
    labels: Optional[List[ColorLabel]] = None
    cameras: Optional[List[_FilterText]] = None
    lenses: Optional[List[_FilterText]] = None
    things: Optional[List[_FilterText]] = None
    subjects: Optional[List[str]] = None
    ids: Optional[List[str]] = None
    dateFrom: Optional[str] = None
    dateTo: Optional[str] = None
    only: Optional[str] = None
    origin: Optional[str] = None
    source: Optional[SourceFilter] = None


class AlbumFilters(BaseModel):
    """The filters of `GET /v1/image-hub/assets` that make sense for later photos."""

    # Whatever is unknown would be lost, and the album would show too much.
    model_config = ConfigDict(extra="forbid")

    search: Optional[str] = Field(None, min_length=1, max_length=200)
    types: Optional[
        Annotated[
            List[Literal["JPEG", "RAW", "VIDEO"]], Field(min_length=1, max_length=3)
        ]
    ] = None
    ratings: Optional[
        Annotated[
            List[Annotated[int, Field(ge=1, le=5)]], Field(min_length=1, max_length=5)
        ]
    ] = None
    labels: Optional[Annotated[List[ColorLabel], Field(min_length=1, max_length=6)]] = (
        None
    )
    cameras: Optional[Names] = None
    lenses: Optional[Names] = None
    #: Photos that show all of them.
    things: Optional[Names] = None
    subjects: Optional[Annotated[List[UUID], Field(min_length=1, max_length=20)]] = None
    dateFrom: Optional[date] = None
    dateTo: Optional[date] = None
    aiPicks: Optional[Literal[True]] = None
    aiDiscards: Optional[Literal[True]] = None
    origin: Optional[Literal["original", "export"]] = None
    source: Optional[SourceFilter] = None
    area: Optional[MapArea] = None


class SmartAlbumIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    filters: AlbumFilters

    @field_validator("name", mode="before")
    @classmethod
    def _strip_name(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @field_validator("filters")
    @classmethod
    def _not_empty(cls, value: AlbumFilters) -> AlbumFilters:
        if not value.model_dump(exclude_none=True):
            raise ValueError("An album needs a search or a filter")
        return value


class SmartAlbumOut(BaseModel):
    id: UUID
    name: str
    filters: dict[str, Any]


class GalleryIn(BaseModel):
    title: OneLine = Field(..., min_length=1, max_length=120)
    downloads: bool = False
    #: Without it, the link works until the gallery is deleted.
    expires_at: Optional[AwareDatetime] = None
    #: What visitors have to enter. None leaves it as it is, an empty text removes it.
    password: Optional[str] = Field(default=None, max_length=200)
    #: Visitors mark the photos they want, and write about them.
    selection: bool = False
    #: How many the owner expects. Visitors may choose more.
    selection_limit: Optional[int] = Field(default=None, ge=1, le=500)
    # The rest is only for galleries on the gallery host.
    text: SeveralLines = Field(default="", max_length=2000)
    sender: OneLine = Field(default="", max_length=120)
    stars: bool = False
    comments_allowed: bool = False
    #: Downloads are as large as the photo.
    full_size: bool = False
    #: The number of the photo at the top. Without it, the first one.
    cover: Optional[int] = Field(default=None, ge=1)


class GalleryCreate(GalleryIn):
    #: On the gallery host in the internet, instead of the address of this server.
    on_host: bool = False
    # Without a project, photos have the edits of the project they were added to last.
    project_id: Optional[UUID] = None
    photo_ids: List[UUID] = Field(..., min_length=1, max_length=500)


class GalleryFirstPhoto(BaseModel):
    number: int
    version: int


class GalleryOut(BaseModel):
    id: UUID
    title: str
    downloads: bool
    expires_at: Optional[UtcDatetime]
    created_at: UtcDatetime
    #: None if the link cannot be shown any more, because SECRET_KEY has changed.
    token: Optional[str]
    total: int
    finished: int
    status: Literal["rendering", "ready", "failed"]
    error_message: Optional[str]
    has_password: bool
    # How often the gallery was opened, and when last.
    views: int
    last_viewed_at: Optional[UtcDatetime]
    selection: bool
    selection_limit: Optional[int]
    selection_sent_at: Optional[UtcDatetime]
    #: It was sent, and the owner has not looked at it.
    selection_new: bool
    #: How many visitors of the gallery host have chosen photos but not sent them.
    still_choosing: int = 0
    #: How many photos visitors have chosen.
    chosen: int
    on_host: bool = False
    #: The whole link, if it does not lead to this server.
    link: Optional[str] = None
    #: Whether visitors see the present state.
    published: bool = True
    publish_problem: Optional[str] = None
    text: str = ""
    sender: str = ""
    stars: bool = False
    comments_allowed: bool = False
    full_size: bool = False
    cover: Optional[int] = None
    #: How many comments wait for the owner.
    open_comments: int = 0
    #: So that the owner finds a gallery by looking.
    first_photos: List[GalleryFirstPhoto] = []


class GalleryVisitorOut(BaseModel):
    id: int
    name: str
    sent_at: Optional[UtcDatetime]
    message: str
    chosen: int


class GalleryPhotoOut(BaseModel):
    number: int
    asset_id: UUID
    version: int
    width: int
    height: int
    #: Names of the visitors who chose it. Without a name for those at this server.
    chosen_by: List[str]
    note: str = ""
    #: What visitors gave, with their names.
    stars: List[tuple[str, int]]


class GalleryCommentOut(BaseModel):
    id: int
    #: None if it is about the whole gallery.
    number: Optional[int]
    text: str
    shape: Optional[dict[str, Any]]
    created_at: UtcDatetime
    done: bool
    by_owner: bool
    name: Optional[str]


class GalleryDetail(GalleryOut):
    #: None if the photos were not shared from a project, or it is gone.
    project_id: Optional[UUID]
    photos: List[GalleryPhotoOut]
    visitors: List[GalleryVisitorOut]
    comments: List[GalleryCommentOut]


class GalleryPhotosIn(BaseModel):
    photo_ids: List[UUID] = Field(..., min_length=1, max_length=500)


class GalleryAnswerIn(BaseModel):
    number: Optional[int] = None
    text: SeveralLines = Field(..., min_length=1, max_length=2000)


class GalleryCommentChange(BaseModel):
    done: bool


class GalleryHostOut(BaseModel):
    """The small server in the internet that shows galleries."""

    connected: bool
    address: Optional[str] = None
    #: Why the last attempt failed.
    problem: Optional[str] = None
    reached_at: Optional[UtcDatetime] = None
    # While Arciva sets one up at Fly.io.
    setting_up: bool = False
    step: Optional[Literal["app", "volume", "machine", "start"]] = None
    setup_error: Optional[str] = None


class GalleryHostIn(BaseModel):
    address: str = Field(..., max_length=300)
    key: SecretStr = Field(..., min_length=20, max_length=300)


class FlySetupIn(BaseModel):
    token: SecretStr = Field(..., min_length=20, max_length=20_000)
    name: str = Field(..., max_length=30)
    organisation: str = Field(default="personal", pattern=r"^[a-z0-9-]{1,60}$")


class GalleryPassword(BaseModel):
    password: str = Field(..., max_length=200)


class SharedPhoto(BaseModel):
    number: int
    width: int
    height: int
    chosen: bool = False
    note: str = ""


class SharedGalleryOut(BaseModel):
    """What visitors see. Nothing here tells who shared the photos."""

    title: str
    downloads: bool
    complete: bool
    photos: List[SharedPhoto]
    selection: bool = False
    selection_limit: Optional[int] = None
    #: Then nothing can be changed any more, until the owner opens it again.
    selection_sent: bool = False


class GalleryChoiceIn(BaseModel):
    chosen: bool
    note: SeveralLines = Field(default="", max_length=500)


class GallerySelectionIn(BaseModel):
    message: SeveralLines = Field(default="", max_length=2000)


class GalleryChosenPhoto(BaseModel):
    asset_id: UUID
    number: int
    chosen: bool
    note: str


class GallerySelectionOut(BaseModel):
    """What visitors chose or wrote about, in the order of the gallery."""

    #: None if the photos were not shared from a project, or it is gone.
    project_id: Optional[UUID]
    sent_at: Optional[UtcDatetime]
    message: str
    photos: List[GalleryChosenPhoto]


class EditVersionIn(BaseModel):
    name: OneLine = Field(..., min_length=1, max_length=60)
    #: Empty for the photo without edits.
    adjustments: QuickFixAdjustments


class EditVersionOut(BaseModel):
    id: UUID
    name: str
    adjustments: dict[str, Any]


class SuggestedAdjustmentsRequest(BaseModel):
    asset_ids: List[UUID] = Field(..., min_length=1, max_length=100)


class MarksChange(BaseModel):
    # On the clock of the device.
    changed_at: AwareDatetime
    # What the device got from the server before.
    base: PhotoMarks
    # Only what the user changed.
    now: PhotoMarks


class EditsChange(BaseModel):
    changed_at: AwareDatetime
    # Null for a photo without edits.
    base: Optional[QuickFixAdjustments]
    now: Optional[QuickFixAdjustments]
    # The `turn` of the photo for which these edits are.
    turn: int = Field(default=0, ge=0, le=3)


class PhotoChange(BaseModel):
    project_id: UUID
    asset_id: UUID
    marks: Optional[MarksChange] = None
    edits: Optional[EditsChange] = None


class DeviceChanges(BaseModel):
    # Shown in the names of versions, such as "Pixel 8".
    device: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)
    ]
    # The time on the device now, because its clock can be wrong.
    sent_at: AwareDatetime
    photos: list[PhotoChange] = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def _each_once(self) -> "DeviceChanges":
        if len({(p.project_id, p.asset_id) for p in self.photos}) < len(self.photos):
            raise ValueError("Send each photo of a project once.")
        return self


class MergedPhoto(BaseModel):
    project_id: UUID
    asset_id: UUID
    # `gone`: not in this project any more. `images_missing`: nothing was changed. Send
    # the `images` of the edits first, and then the photo again.
    result: Literal["saved", "gone", "images_missing"]
    images: list[str] = []
    # Both sides had changed the edits. This version of the photo keeps the earlier.
    version: Optional[str] = None


# --- other computers that help this server ---

HelperKind = Literal["develop", "recognize", "render", "combine"]


class HelperProgram(BaseModel):
    """What a helper calculates with."""

    version: str = Field(max_length=40)
    source: str = Field(max_length=40)
    system: str = Field(max_length=20)


class HelperConnect(HelperProgram):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(max_length=200)


class HelperLogin(BaseModel):
    id: UUID
    name: str
    token: str
    # Lets the helper notice when somebody else answers at this address.
    identity: str


class HelperHello(HelperProgram):
    protocol: int
    hardware_address: Optional[str] = Field(
        default=None, pattern=r"^([0-9a-f]{2}:){5}[0-9a-f]{2}$"
    )


class HelperWelcome(BaseModel):
    name: str
    version: str
    # False if the helper needs another version to get work.
    fits: bool
    max_megapixels: int
    renew_seconds: int


class HelperClaimIn(BaseModel):
    kind: str = Field(max_length=20)


class AtHome(BaseModel):
    key: str
    size: int
    sha256: str


class HelperTask(BaseModel):
    id: UUID
    kind: str
    details: Dict[str, Any]
    files: list[str]
    #: Where the file `original` is in the storage at home, if it is there.
    original_at_home: Optional[AtHome] = None


class HelperClaim(BaseModel):
    work: Optional[HelperTask] = None
    refused: Optional[Literal["outdated", "paused", "off", "resting"]] = None
    retry_seconds: float = 0


class HelperFinish(BaseModel):
    state: Literal["done", "failed", "back"]
    reason: Optional[str] = Field(default=None, max_length=500)
    answer: Dict[str, Any] = {}


class HelperFinished(BaseModel):
    # False if somebody else has the work by now, or the answer was refused.
    stored: bool


class HelperCode(BaseModel):
    code: str
    expires_at: datetime


class HelperWorkOut(BaseModel):
    kind: HelperKind
    enabled: bool
    in_work: int
    done_today: int
    # Why it gets nothing at the moment, after several failures.
    rests_until: Optional[datetime] = None
    problem: Optional[str] = None


class HelperOut(BaseModel):
    id: UUID
    name: str
    system: Optional[str]
    version: Optional[str]
    ip_address: Optional[str]
    state: Literal["working", "ready", "paused", "outdated", "resting", "away"]
    created_at: datetime
    last_seen_at: Optional[datetime]
    # Whether the server knows its network card.
    can_be_woken: bool
    # Whether the server may do it on its own.
    wakes: bool
    woken_at: Optional[datetime]
    work: list[HelperWorkOut]


class WorkOut(BaseModel):
    kind: HelperKind
    waiting: int
    in_work: int
    # Of the server itself.
    in_work_here: int
    done_today: int
    done_today_here: int
    failed: int
    # The first of those that belong to the owner.
    failed_photos: list[NamedPhoto]
    seconds_left: Optional[int] = None


class DevicesOut(BaseModel):
    name: str
    version: str
    # Whether the server works as well while helpers do.
    server_helps: bool
    helpers: list[HelperOut]
    work: list[WorkOut]


class BackupOut(BaseModel):
    """How safe the database is, for the owner."""

    made_at: Optional[datetime] = None
    size: Optional[int] = None
    photos: Optional[int] = None
    folder: Optional[str] = None
    # Whether server and backups are on one disk, which can break.
    same_disk: Optional[bool] = None
    running: bool = False
    problem: Optional[str] = None
    interval_hours: int
    late: bool = False


class HelperChange(BaseModel):
    name: Optional[
        Annotated[
            str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)
        ]
    ] = None
    paused: Optional[bool] = None
    wakes: Optional[bool] = None
    # Kinds that are not named stay as they are.
    kinds: Dict[HelperKind, bool] = {}


class ServerHelps(BaseModel):
    server_helps: bool


class TryAgain(BaseModel):
    kind: HelperKind


class Helping(BaseModel):
    """This computer as a helper of another server. Only in the desktop application."""

    available: bool
    connected: bool = False
    # The server does not want its help any more.
    removed: bool = False
    # What this computer would be called.
    name: str = ""
    server: Optional[str] = None
    active: bool = True
    with_computer: bool = False
    state: Optional[
        Literal[
            "connecting",
            "ready",
            "working",
            "paused",
            "resting",
            "outdated",
            "unreachable",
            "foreign",
            "removed",
            "stopped",
            "paused_here",
            "off_hours",
        ]
    ] = None
    in_work: int = 0
    done: int = 0
    failed: int = 0
    version: str = ""
    server_version: Optional[str] = None
    problem: Optional[str] = None
    # Paused at this computer, such as next to the clock of Windows.
    paused: bool = False
    # When it helps, such as "22:00-07:00". Null for all hours.
    hours: Optional[str] = None
    # Whether it may use the graphics card, and what became of that.
    graphics: bool = False
    graphics_state: Optional[Literal["untried", "used", "unusable"]] = None
    graphics_note: Optional[str] = None


class HelpingConnect(BaseModel):
    server: str = Field(min_length=1, max_length=300)
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(default="", max_length=50)
    with_computer: bool = True


class HelpingChange(BaseModel):
    active: Optional[bool] = None
    with_computer: Optional[bool] = None
    graphics: Optional[bool] = None
    paused: Optional[bool] = None
    # Null for all hours.
    hours: Optional[str] = Field(
        default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$"
    )

    @field_validator("hours")
    @classmethod
    def _are_hours(cls, hours: str | None) -> str | None:
        if hours and hours[:5] == hours[6:]:
            raise ValueError("Both times are the same.")
        return hours


class HelpingEnded(BaseModel):
    # False if the server did not answer. It still shows this computer then.
    server_knows: bool


# --- the storage at home, see docs/home-storage.md ---


class StorageConnect(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(max_length=200)
    #: Of the curve P-256, in base64. The other part stays there.
    public_key: str = Field(min_length=80, max_length=400)
    #: Of the folder with the originals, see `originals.MARKER`.
    folder_mark: str = Field(pattern=r"^[0-9a-f]{32}$")
    #: Of a random number that it only shows after it knows the one of the server.
    commitment: str = Field(pattern=r"^[0-9a-f]{64}$")
    version: str = Field(max_length=40)
    system: str = Field(max_length=20)
    protocol: int


class StorageLogin(BaseModel):
    id: UUID
    name: str
    #: Public key of this server. The storage talks to no other one.
    identity: str
    #: Random. Both numbers and keys give the words that somebody compares.
    number: str


class StorageNumber(BaseModel):
    number: str = Field(pattern=r"^[0-9a-f]{64}$")


class HomeLimits(BaseModel):
    """Set at home. This server can only look at them."""

    read_bytes_a_day: int = Field(ge=0)
    aside_a_day: int = Field(ge=0)
    reserve_bytes: int = Field(ge=0)


class StorageStatus(BaseModel):
    state: Literal["connected", "drive_gone", "taken_over", "full", "stopped"]
    free: Optional[int] = Field(default=None, ge=0)
    total: Optional[int] = Field(default=None, ge=0)
    limits: Optional[HomeLimits] = None
    #: Deleted photos that wait until somebody at home agrees.
    must_agree: int = Field(default=0, ge=0)


class StorageHello(BaseModel):
    version: str = Field(max_length=40)
    system: str = Field(max_length=20)
    protocol: int
    folder_mark: str = Field(pattern=r"^[0-9a-f]{32}$")
    status: StorageStatus


class StorageWelcome(BaseModel):
    version: str
    protocol: int
    #: False if one of both has to be updated.
    fits: bool
    #: False until the owner has compared the words.
    confirmed: bool


class StorageAsk(BaseModel):
    #: The kinds it would do now. Leaves out those over its limits.
    accepts: list[str] = Field(max_length=20)
    #: Orders that it has. All others were lost on the way.
    works_on: list[UUID] = Field(default_factory=list, max_length=100)
    status: StorageStatus


class StorageOrder(BaseModel):
    #: JSON as a text, as exactly this was signed. Null if there is nothing to do.
    order: Optional[str] = None
    signature: Optional[str] = None


class StorageAnswer(BaseModel):
    #: `other`: the file with this name is not the one of the order.
    state: Literal["done", "missing", "taken", "other", "refused"]
    reason: Optional[str] = Field(default=None, max_length=300)
    size: Optional[int] = Field(default=None, ge=0)
    sha256: Optional[str] = Field(default=None, pattern=r"^[0-9a-f]{64}$")


class StorageHeard(BaseModel):
    #: What was wrong with the answer.
    problem: Optional[str] = None


class HomeCodeIn(OwnPassword):
    #: The storage whose place the new one takes, for example after a new NAS.
    replaces: Optional[UUID] = None


class HomeProblem(BaseModel):
    asset_id: UUID
    name: str
    problem: Literal["missing", "damaged"]


class StorageAgentOut(BaseModel):
    id: UUID
    name: str
    #: Others only have copies.
    is_main: bool
    state: Literal[
        "unconfirmed",
        "connected",
        "away",
        "drive_gone",
        "taken_over",
        "full",
        "stopped",
    ]
    #: Only until they were compared.
    words: Optional[str]
    system: Optional[str]
    version: Optional[str]
    ip_address: Optional[str]
    last_seen_at: Optional[datetime]
    stored: int
    stored_bytes: int
    #: Originals that this server does not have any more.
    only_there: int
    waiting: int
    free_bytes: Optional[int]
    total_bytes: Optional[int]
    limits: Optional[HomeLimits]
    must_agree: int
    last_backup_at: Optional[datetime]
    problems: list[HomeProblem]


class HomeStorageOut(BaseModel):
    only_at_home: bool
    server_nearly_full: bool
    agents: list[StorageAgentOut]


class HomeStorageChange(BaseModel):
    only_at_home: bool


class StorageAgentChange(BaseModel):
    name: str = Field(min_length=1, max_length=50)


class HomeWaiting(BaseModel):
    """What everybody may know: which of their own photos are not at home yet."""

    connected: bool
    there: bool = False
    last_seen_at: Optional[datetime] = None
    asset_ids: list[UUID] = Field(default_factory=list)


class PhotoReading(BaseModel):
    """What `services/photo_readings.py` finds at home."""

    width: Optional[int] = Field(default=None, ge=1, le=1_000_000)
    height: Optional[int] = Field(default=None, ge=1, le=1_000_000)
    taken_at: Optional[datetime] = None
    pixel_hash: Optional[str] = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    #: Whether these are the pixels of the sensor. Older storages do not say it.
    developed: bool = False
    metadata: Optional[dict[str, Any]] = None
    warnings: list[str] = Field(default_factory=list, max_length=50)


class IncomingPhoto(BaseModel):
    """A file that somebody has copied to the storage at home."""

    #: The folder of an account, or empty for the owner.
    account: str = Field(default="", max_length=200)
    #: Below the one of the account, as the photo had it on its card.
    folder: str = Field(default="", max_length=1000)
    name: str = Field(min_length=1, max_length=250)
    size: int = Field(ge=1)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    #: Not in the first request, which only asks whether the photo is new.
    reading: Optional[PhotoReading] = None


class IncomingAnswer(BaseModel):
    """`new`: send its reading. `take`: put it at `key`, and say so. `known`: it should
    be at `key`, if there is one."""

    state: Literal["new", "take", "known", "refused"]
    key: Optional[str] = None
    reason: Optional[str] = None


class SignedAnswer(BaseModel):
    #: JSON as a text, as exactly this was signed.
    answer: str
    signature: str


class IncomingStored(BaseModel):
    key: str = Field(max_length=1000)
    size: int = Field(ge=1)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
