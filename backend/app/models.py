# backend/app/models.py
from __future__ import annotations

import enum
import uuid
from collections.abc import Callable
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import (
    String,
    Text,
    Enum as SAEnum,
    Float,
    ForeignKey,
    BigInteger,
    Integer,
    LargeBinary,
    DateTime,
    PrimaryKeyConstraint,
    Boolean,
    text,
    JSON,
    Index,
    UniqueConstraint,
    TypeDecorator,
    event,
)
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import (
    Mapped,
    ORMExecuteState,
    Session,
    mapped_column,
    with_loader_criteria,
)
from sqlalchemy.sql import func

from .db import Base


# Custom UUID type that works with both PostgreSQL and SQLite
class GUID(TypeDecorator):
    """Platform-independent GUID type.

    Uses PostgreSQL's UUID type when available, otherwise uses
    CHAR(32) storing as stringified hex values.
    """

    impl = String
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(UUID(as_uuid=True))
        else:
            return dialect.type_descriptor(String(32))

    def process_bind_param(self, value, dialect):
        if value is None:
            return value
        elif dialect.name == "postgresql":
            return value
        else:
            if not isinstance(value, uuid.UUID):
                return uuid.UUID(value).hex
            else:
                return value.hex

    def process_result_value(self, value, dialect):
        if value is None:
            return value
        else:
            if not isinstance(value, uuid.UUID):
                return uuid.UUID(value)
            else:
                return value


class AssetStatus(str, enum.Enum):
    UPLOADING = "UPLOADING"
    QUEUED = "QUEUED"
    PROCESSING = "PROCESSING"
    READY = "READY"
    DUPLICATE = "DUPLICATE"
    MISSING_SOURCE = "MISSING_SOURCE"
    ERROR = "ERROR"


def _now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(
        String(255), nullable=False, unique=True, index=True
    )
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    # The name of the folder with the originals. Set with the first photo.
    originals_folder: Mapped[Optional[str]] = mapped_column(
        String(255), nullable=True, unique=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    #: Manages the accounts of this server. Nullable like all columns added later.
    is_owner: Mapped[Optional[bool]] = mapped_column(Boolean, default=False)
    #: Set while the owner does not let this account in.
    locked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    #: Set until the worker has deleted all photos of this account.
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    #: Of the authenticator app, encrypted. In use only after the first right code.
    totp_secret: Mapped[Optional[str]] = mapped_column(Text)
    totp_enabled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    #: The time of the last code, as each may be used only once.
    totp_last_step: Mapped[Optional[int]] = mapped_column(BigInteger)
    #: Hashes of the codes that are left.
    recovery_codes: Mapped[Optional[list[str]]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql")
    )
    #: When the user last looked at the list of devices.
    devices_seen_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    #: Whether the interface offers the tools for scans of film.
    analog_tools: Mapped[Optional[bool]] = mapped_column(Boolean, default=False)


class LibraryRevision(Base):
    """The order of one account. A fresh value invalidates all earlier anchors."""

    __tablename__ = "library_revisions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    revision: Mapped[uuid.UUID] = mapped_column(GUID, nullable=False)


class ScoreRevision(Base):
    """AI scores can change while the order of the library remains the same."""

    __tablename__ = "score_revisions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    revision: Mapped[uuid.UUID] = mapped_column(GUID, nullable=False)


@event.listens_for(Base.metadata, "after_create")
def _library_triggers(metadata: Any, conn: Any, tables: list[Any], **_: Any) -> None:
    # Tools and tests build fresh databases from the models alone. On an upgrade
    # schema_utils first has to add the columns that the triggers read.
    if Asset.__table__ in tables and LibraryRevision.__table__ in tables:
        from .library_triggers import create_missing

        create_missing(conn)


class UserSession(Base):
    __tablename__ = "user_sessions"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    device: Mapped[Optional[str]] = mapped_column(String(80))
    ip_address: Mapped[Optional[str]] = mapped_column(String(45))
    #: Whether nobody had logged in to this account on the device before.
    new_device: Mapped[Optional[bool]] = mapped_column(Boolean)


class SecurityEvent(Base):
    """Logins and changes of accounts, for the question "was that me?"."""

    __tablename__ = "security_events"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    #: Whom it is about. Empty when the account is gone.
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    kind: Mapped[str] = mapped_column(String(40), nullable=False)
    detail: Mapped[Optional[str]] = mapped_column(String(255))
    device: Mapped[Optional[str]] = mapped_column(String(80))
    ip_address: Mapped[Optional[str]] = mapped_column(String(45))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, index=True
    )


class Project(Base):
    __tablename__ = "projects"
    # Photos of one album arrive at the same time.
    __table_args__ = (
        Index("uq_projects_moved_from", "user_id", "moved_from", unique=True),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    client: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    stack_pairs_enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    tags: Mapped[Optional[list[str]]] = mapped_column(JSON, nullable=True)
    archived_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # The album of another program whose photos come here, like "lightroom:Norway".
    moved_from: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ColorLabel(str, enum.Enum):
    NONE = "None"
    RED = "Red"
    GREEN = "Green"
    BLUE = "Blue"
    YELLOW = "Yellow"
    PURPLE = "Purple"


#: What an index has of the name of a file. PostgreSQL cannot index much longer texts.
FILE_NAME_LENGTH = 300
FILE_NAME = f"lower(substr(original_filename, 1, {FILE_NAME_LENGTH}))"
#: SQLite is told to read these, see `_photos_query` in services/assets.py.
LISTED_ASSETS = "ix_assets_row_source"
LISTED_LINKS = "ix_project_assets_listed"
BROKEN_ASSETS = "ix_assets_broken"
UNEXPLAINED_ANALYSES = "ix_photo_analyses_unexplained"
CHOSEN_COVERS = "ix_project_assets_chosen"
PICKED_STATES = "ix_metadata_states_picked"

#: Conditions of indexes with few photos. A query finds them only with the same words.
BROKEN = (
    "(assets.status IN ('ERROR', 'MISSING_SOURCE')"
    " OR assets.metadata_warnings LIKE '%DERIVATIVES_FAILED%'"
    " OR assets.metadata_warnings LIKE '%INCOMPLETE_FILE%')"
)
#: Judged by the assistant of an earlier version, which kept no reasons.
UNEXPLAINED = (
    "(photo_analyses.status = 'done' AND photo_analyses.score IS NOT NULL"
    " AND CAST(photo_analyses.details AS TEXT) NOT LIKE '%\"reasons\"%')"
)
CHOSEN = "project_assets.is_preview"
PICKED = "asset_metadata_states.picked"


class Asset(Base):
    __tablename__ = "assets"
    __table_args__ = (
        # Everything that finds and sorts the photos of the library. The rows themselves
        # are large, so a library of 300,000 photos is read from here only.
        Index(
            "ix_assets_listed_source",
            "user_id",
            "status",
            "trashed_at",
            "taken_at",
            "created_at",
            "id",
            "format",
            "source",
            "kind",
        ),
        # The same for the search. PostgreSQL cannot index texts of any length.
        Index(
            "ix_assets_search_source",
            "user_id",
            "status",
            "trashed_at",
            "taken_at",
            "created_at",
            "id",
            "search_terms",
            "original_filename",
            "source",
            "kind",
            info={"dialect": "sqlite"},
        ).ddl_if(dialect="sqlite"),
        # A row of the list of a project, see `_LIST_COLUMNS` in services/assets.py. The
        # table keeps the metadata between the rows, which spreads them over the disk.
        Index(
            LISTED_ASSETS,
            "id",
            "status",
            "trashed_at",
            "sha256",
            "taken_at",
            "original_filename",
            "metadata_warnings",
            "created_at",
            "width",
            "height",
            "turn",
            "developed",
            "source",
            "kind",
            "placeholder",
            info={"dialect": "sqlite"},
        ).ddl_if(dialect="sqlite"),
        # Files of one shot have the same name, see services/pairing.py.
        Index(
            "ix_assets_name",
            "user_id",
            text(FILE_NAME),
            info={"dialect": "sqlite"},
        ).ddl_if(dialect="sqlite"),
        Index(
            "ix_assets_name_c",
            "user_id",
            text(f'({FILE_NAME} COLLATE "C")'),
            info={"dialect": "postgresql"},
        ).ddl_if(dialect="postgresql"),
        # For everything that starts with the photos of a project: whether each of them
        # is shown, and its place in the order of the library.
        Index(
            "ix_assets_dated_source",
            "id",
            "user_id",
            "status",
            "trashed_at",
            "taken_at",
            "created_at",
            "source",
            "kind",
        ),
        # The facets and the map are filtered as well. Without the last two columns,
        # that reads the row of each photo.
        Index(
            "ix_assets_camera_source",
            "user_id",
            "status",
            "trashed_at",
            "camera",
            "source",
            "kind",
        ),
        Index(
            "ix_assets_lens_source",
            "user_id",
            "status",
            "trashed_at",
            "lens",
            "source",
            "kind",
        ),
        Index("ix_assets_changed", "user_id", "changed_at"),
        Index("ix_assets_developed", "developed", "completed_at"),
        # Few photos at a time are in these, which open pages and the worker look for.
        # Without the first one, SQLite reads all photos of the account for the trash.
        Index(
            "ix_assets_trashed",
            "user_id",
            "trashed_at",
            "id",
            sqlite_where=text("trashed_at IS NOT NULL"),
            postgresql_where=text("trashed_at IS NOT NULL"),
        ),
        Index(
            "ix_assets_undeveloped",
            "user_id",
            "trashed_at",
            sqlite_where=text("developed IS 0"),
            postgresql_where=text("developed IS false"),
        ),
        Index(
            "ix_assets_turn_due",
            "id",
            sqlite_where=text("turn_due IS 1"),
            postgresql_where=text("turn_due IS true"),
        ),
        Index(
            "ix_assets_not_indexed",
            "status",
            sqlite_where=text("search_terms IS NULL"),
            postgresql_where=text("search_terms IS NULL"),
        ),
        Index(
            "ix_assets_places_source",
            "user_id",
            "status",
            "trashed_at",
            "latitude",
            "longitude",
            "source",
            "kind",
            sqlite_where=text("latitude IS NOT NULL"),
            postgresql_where=text("latitude IS NOT NULL"),
        ),
        Index(
            BROKEN_ASSETS,
            "user_id",
            "completed_at",
            sqlite_where=text(BROKEN),
            postgresql_where=text(BROKEN),
        ),
        # The import asks for every photo whether the account has the same picture.
        Index("ix_assets_pixels", "user_id", "pixel_hash"),
        # Finds names that are taken. Network drives often ignore upper and lower case.
        Index("ix_assets_original", text("lower(storage_uri)")),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    sha256: Mapped[Optional[str]] = mapped_column(
        String(64), nullable=True, unique=True
    )
    format: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="UNKNOWN",
        server_default=text("'UNKNOWN'"),
    )
    original_filename: Mapped[str] = mapped_column(Text, nullable=False)
    mime: Mapped[str] = mapped_column(String(255), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)

    width: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    height: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    taken_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Set by the user. The date in the file must not replace it.
    date_chosen: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)

    storage_uri: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )  # Relative path under APP_MEDIA_ROOT
    status: Mapped[AssetStatus] = mapped_column(
        SAEnum(AssetStatus), nullable=False, default=AssetStatus.UPLOADING
    )
    queued_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    processing_started_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    metadata_warnings: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"),
        nullable=True,
    )
    # Taken from metadata_json for search and filters. The terms are NULL until then.
    camera: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    lens: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    search_terms: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    # From another program. Those in the file itself are in metadata_json.
    keywords: Mapped[Optional[list[str]]] = mapped_column(JSON, nullable=True)
    # What the user wrote: title, caption, keywords and copyright. These replace those
    # in the file, also if they are empty. What is missing here is as in the file.
    texts: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    # What the user knows about a photo on film: the film, the camera, the frame and so
    # on. See `schemas.FilmData`.
    film: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    # Where the user says the photo was taken: latitude and longitude, or both without a
    # value for nowhere. NULL is the place in the file.
    place: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    # Quarters of a full turn, clockwise, that the user or the import gave the photo
    # after its orientation in the file was applied.
    # Width and height are those of the turned photo.
    turn: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    pixel_format: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    pixel_hash: Mapped[Optional[str]] = mapped_column(
        String(64), nullable=True, unique=False
    )
    reference_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    # "phone" if the backup of a phone sent it, "not-phone" if a user took that back,
    # "unknown" if a restored backup did not know the photo.
    # NULL means that nobody has said. The filter `origin` is something else.
    source: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    # What a photo of a phone shows: photo, screenshot, document, note or received.
    kind: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    # Who said so: rule, model, ai or user. Nothing replaces what the user said.
    kind_by: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    # The user wants to keep it, so that no analysis suggests to delete it.
    keep: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    # The AI needs at least this answer, "photos" or "yes", because of another file
    # of the shot or a source of the merged photo that is gone by now. "said" was
    # "yes" before the user said what this photo shows, and "doubt" is "yes" until
    # the user says that it is not from a phone. See `ai_consent`.
    needs_consent: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    # True until the edits that the phone has announced with the upload are here.
    edits_pending: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    # A ThumbHash as text, for a blurred tile while the picture is not loaded.
    placeholder: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    # Set while the photo is in the trash.
    trashed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # False while a new RAW photo is shown with the picture of the camera.
    developed: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    # True until the worker has looked whether a new photo lies on its side.
    turn_due: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    # Last time a maintenance job found nothing to work with, see `given_up`.
    given_up_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Lets open pages ask for what is new. NULL for photos of earlier versions.
    changed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True, default=_now, onupdate=_now
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AssetFolder(Base):
    """A folder that a photo was in when it was imported. A copy can be in another."""

    __tablename__ = "asset_folders"
    __table_args__ = (Index("ix_asset_folders_user_path", "user_id", "path"),)

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True
    )
    # From the folder the user chose, with "/" between the names.
    path: Mapped[str] = mapped_column(Text, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # The name says that the folder has finished photos instead of originals.
    exported: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Upload(Base):
    """A file that is on its way. It goes on after a break, also of the server."""

    __tablename__ = "uploads"

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    # What the device says about the file, if it does.
    sha256: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    # The photo of the account that already has this file.
    duplicate_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("assets.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # After this, nobody is expected to send it any more, see `unfinished_uploads`.
    # Without it, the time when the photo was announced decides.
    arriving_until: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class KnownFile(Base):
    """A file that an account sent, but that is not the original of a photo.

    It was merged into another photo, or its photo was deleted for good. Devices ask
    for it, so that they do not send the file again.
    """

    __tablename__ = "known_files"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    # Made like `Asset.sha256`.
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    # The photo that has this file now. NULL if it was deleted.
    asset_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("assets.id", ondelete="SET NULL"), nullable=True, index=True
    )


class DeletedPhoto(Base):
    """The ID of a photo that was deleted for good or merged into another one.

    A phone chooses the IDs of its photos. The files of a deleted photo are found by its
    ID and may be removed later, so no other photo may ever get that ID.
    """

    __tablename__ = "deleted_photos"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True)


class ProjectAssetPair(Base):
    __tablename__ = "project_asset_pairs"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    basename: Mapped[str] = mapped_column(Text, nullable=False)
    jpeg_asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    raw_asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (
        UniqueConstraint(
            "project_id",
            "basename",
            name="uq_project_asset_pairs_project_basename",
        ),
        UniqueConstraint(
            "project_id",
            "jpeg_asset_id",
            name="uq_project_asset_pairs_project_jpeg",
        ),
        UniqueConstraint(
            "project_id",
            "raw_asset_id",
            name="uq_project_asset_pairs_project_raw",
        ),
    )


class ProjectAsset(Base):
    __tablename__ = "project_assets"

    id: Mapped[uuid.UUID] = mapped_column(
        "link_id", GUID, primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE")
    )
    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), index=True
    )
    added_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    is_preview: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    preview_order: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # Set while the photo is removed from the project. If it went to the trash with
    # the photo, this is the same time as Asset.trashed_at.
    removed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    pair_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("project_asset_pairs.id", ondelete="SET NULL"),
        nullable=True,
    )
    # The photo on top of the stack this one is in, see `services/photo_stacks.py`.
    stack_id: Mapped[Optional[uuid.UUID]] = mapped_column(GUID, nullable=True)
    # When the photo was taken, or else imported: `PHOTO_DATE` in photo_index.py. It is
    # kept here so that the newest photos are found without reading all others. Only the
    # database writes it, see photo_date_triggers.py.
    photo_date: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        UniqueConstraint(
            "project_id", "asset_id", name="uq_project_assets_project_asset"
        ),
        Index("ix_project_assets_changed", "user_id", "updated_at"),
        # Counting the photos of all projects reads nothing but this.
        Index(
            "ix_project_assets_shown", "project_id", "user_id", "removed_at", "added_at"
        ),
        # Without it, deleting a pair looks at the links of all projects.
        Index("ix_project_assets_pair", "pair_id"),
        Index(
            "ix_project_assets_dated",
            "project_id",
            "user_id",
            "removed_at",
            "photo_date",
        ),
        Index(
            CHOSEN_COVERS,
            "project_id",
            sqlite_where=text(CHOSEN),
            postgresql_where=text(CHOSEN),
        ),
        # All photos of a project in the order of `ix_assets_row_source`, so that
        # a hard disk reads both from the start to the end.
        Index(
            LISTED_LINKS,
            "project_id",
            "asset_id",
            "user_id",
            "removed_at",
            "link_id",
            "is_preview",
            "preview_order",
            "pair_id",
            "added_at",
            "photo_date",
            info={"dialect": "sqlite"},
        ).ddl_if(dialect="sqlite"),
    )


class PhotoMerge(Base):
    """A photo that is made from others. The worker needs this until it has a file."""

    __tablename__ = "photo_merges"

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # "hdr" or "panorama".
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    # That of a panorama, chosen by the photos if empty.
    shape: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    source_ids: Mapped[list[str]] = mapped_column(JSON, nullable=False)


class KeptSimilar(Base):
    """The user looked at a group of similar photos, and keeps all of them."""

    __tablename__ = "kept_similar"

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True
    )
    # The same for all photos of the group. A photo that joins them later has none,
    # so the group is shown again.
    group_id: Mapped[uuid.UUID] = mapped_column(nullable=False)


class Derivative(Base):
    __tablename__ = "derivatives"

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE")
    )
    variant: Mapped[str] = mapped_column(String(64))  # e.g., "thumb_256"
    format: Mapped[str] = mapped_column(String(16))  # e.g., "jpg"
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    storage_key: Mapped[str] = mapped_column(Text)  # Relative path under APP_MEDIA_ROOT
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (PrimaryKeyConstraint("asset_id", "variant"),)


class MetadataState(Base):
    __tablename__ = "asset_metadata_states"
    __table_args__ = (
        Index("ix_metadata_states_changed", "updated_at"),
        Index(
            PICKED_STATES,
            "link_id",
            sqlite_where=text(PICKED),
            postgresql_where=text(PICKED),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    link_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("project_assets.link_id", ondelete="CASCADE"), unique=True
    )
    rating: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    color_label: Mapped[ColorLabel] = mapped_column(
        SAEnum(ColorLabel), nullable=False, default=ColorLabel.NONE
    )
    picked: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    rejected: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    edits: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"),
        nullable=True,
    )
    # Who gave the stars and why, if it was not the user, see
    # photo_suggestions.rating_basis.
    rating_basis: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSON(none_as_null=True), nullable=True
    )
    source_project_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    # When stars, label or flag were changed, and when the edits, on whatever device.
    # NULL before these columns existed.
    marked_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    edited_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class MoveState(str, enum.Enum):
    READING = "reading"
    READY = "ready"
    FAILED = "failed"


class Move(Base):
    """A catalog of another program, whose photos are brought over."""

    __tablename__ = "moves"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    # Known once the catalog is read.
    app: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    state: Mapped[str] = mapped_column(String(16), nullable=False)
    problem: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # See schemas.MoveSummary.
    summary: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class MovePhoto(Base):
    """A photo in such a catalog. Its file may never arrive."""

    __tablename__ = "move_photos"
    __table_args__ = (Index("ix_move_photos_name", "move_id", "name"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    move_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("moves.id", ondelete="CASCADE"), nullable=False
    )
    # Both in the form of services/moving/record.py, to find them again.
    name: Mapped[str] = mapped_column(Text, nullable=False)
    path: Mapped[str] = mapped_column(Text, nullable=False)
    record: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    # The photo in the library, once it arrived.
    asset_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("assets.id", ondelete="SET NULL"), nullable=True, index=True
    )


class ArrivingRecord(Base):
    """What another program knew about a photo, until the photo is processed."""

    __tablename__ = "arriving_records"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    move_photo_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("move_photos.id", ondelete="SET NULL"), nullable=True, index=True
    )
    app: Mapped[str] = mapped_column(String(32), nullable=False)
    record: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(128), primary_key=True)
    value: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Look(Base):
    """Edits a user saved under a name, without crop and geometry."""

    __tablename__ = "looks"
    __table_args__ = (UniqueConstraint("user_id", "name", name="uq_looks_user_name"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    #: The group it is shown in, if the user chose one.
    category: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    adjustments: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=False
    )
    #: What the photo had in its own sliders, if it had a look below them when this one
    #: was saved. `adjustments` contain both. See services/looks.py.
    own: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=True
    )


class LayerPreset(Base):
    """A template for layers that a user saved."""

    __tablename__ = "layer_presets"
    __table_args__ = (
        UniqueConstraint("user_id", "name", name="uq_layer_presets_user_name"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    #: schemas.LayerPresetSettings
    settings: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=False
    )
    #: In the list of the user, from 0.
    position: Mapped[int] = mapped_column(Integer, nullable=False)


class Sound(Base):
    """Music for films. The file is in `sounds/<account>/`."""

    __tablename__ = "sounds"
    __table_args__ = (
        UniqueConstraint("user_id", "sha256", name="uq_sounds_user_file"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    artist: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    seconds: Mapped[float] = mapped_column(Float, nullable=False)
    #: Like ".mp3".
    suffix: Mapped[str] = mapped_column(String(8), nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ColorProfile(Base):
    """A calibration of a camera or the look of a film, made from color charts.

    Edits contain the values they use, so photos stay as they are when a profile changes
    or is deleted.
    """

    __tablename__ = "color_profiles"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    #: "calibration" or "film"
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    #: As `Asset.camera`. Only for calibrations.
    camera: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    #: schemas.CalibrationDocument or schemas.FilmDocument
    document: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class LookupTable(Base):
    """A lookup table that a user can apply. See services/lookup_tables.py."""

    __tablename__ = "lookup_tables"
    __table_args__ = (
        UniqueConstraint("user_id", "content", name="uq_lookup_tables_user_content"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    #: Name of the file, which is the checksum of its content.
    content: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    #: "file", "edits" or "film"
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    #: Not offered any more, but edits may still refer to it.
    removed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class Creation(Base):
    """A draft that a user makes of photos, such as a collage."""

    __tablename__ = "creations"
    __table_args__ = (Index("ix_creations_user", "user_id", "updated_at"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    # The project whose edits the photos have.
    project_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    #: Same format as schemas.CreationDocument.
    document: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=False
    )
    # Rises with every change, so that two devices do not overwrite each other.
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    trashed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class SmartAlbum(Base):
    """Filters of the library under a name. Its photos are looked up each time."""

    __tablename__ = "smart_albums"
    __table_args__ = (
        UniqueConstraint("user_id", "name", name="uq_smart_albums_user_name"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    filters: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=False
    )


class Gallery(Base):
    """Copies of photos that everybody with the link can see, without an account."""

    __tablename__ = "galleries"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    #: The fingerprint of the secret part of the link, see services/sealed.py.
    token: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    #: The secret part itself, encrypted, because the owner copies the link again later.
    sealed_token: Mapped[Optional[str]] = mapped_column(Text)
    downloads: Mapped[bool] = mapped_column(Boolean, nullable=False)
    expires_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    total: Mapped[int] = mapped_column(Integer, nullable=False)
    #: The finished copies in their order: asset_id, width, height, version, files, and
    #: removed. The number that visitors know is the place in this list.
    photos: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=False
    )
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    #: What visitors have to enter. Empty: the link is enough.
    password_hash: Mapped[Optional[str]] = mapped_column(Text)
    #: How often the gallery was opened, and when last.
    views: Mapped[Optional[int]] = mapped_column(Integer, default=0)
    last_viewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    #: Whether visitors choose photos, and how many the owner expects.
    selection: Mapped[Optional[bool]] = mapped_column(Boolean, default=False)
    selection_limit: Mapped[Optional[int]] = mapped_column(Integer)
    #: The project the photos were shared from.
    project_id: Mapped[Optional[uuid.UUID]] = mapped_column(GUID)
    #: On the gallery host in the internet, instead of the address of this server.
    on_host: Mapped[Optional[bool]] = mapped_column(Boolean, default=False)
    #: What visitors read: a greeting, and who shares the photos.
    text: Mapped[Optional[str]] = mapped_column(Text)
    sender: Mapped[Optional[str]] = mapped_column(String(120))
    stars: Mapped[Optional[bool]] = mapped_column(Boolean, default=False)
    comments_allowed: Mapped[Optional[bool]] = mapped_column(Boolean, default=False)
    #: Downloads are as large as the photo.
    full_size: Mapped[Optional[bool]] = mapped_column(Boolean, default=False)
    #: The number of the photo at the top of the page.
    cover: Mapped[Optional[int]] = mapped_column(Integer)
    #: The checksum of the state on the gallery host. Empty: it is not there.
    published: Mapped[Optional[str]] = mapped_column(String(64))
    publish_problem: Mapped[Optional[str]] = mapped_column(Text)
    #: What visitors said on the gallery host, see services/gallery_host.py. At the
    #: address of this server, it is in the tables below.
    feedback: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql")
    )
    feedback_number: Mapped[Optional[int]] = mapped_column(Integer)
    #: Retired hosts can have issued the same visitor and comment IDs as a new host.
    feedback_id_base: Mapped[int] = mapped_column(
        BigInteger, default=0, server_default="0"
    )
    #: Local cursor across both the visitor tables and the last hosted snapshot.
    feedback_revision: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0"
    )
    feedback_checked_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True)
    )
    #: The owner has not looked at it.
    feedback_new: Mapped[Optional[bool]] = mapped_column(Boolean, default=False)
    #: The gallery whose selection this one delivers, finished. It may be gone.
    delivers_id: Mapped[Optional[uuid.UUID]] = mapped_column(GUID)


class GalleryVisitor(Base):
    """Somebody who chose or wrote something in a gallery at this server."""

    __tablename__ = "gallery_visitors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    gallery_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("galleries.id", ondelete="CASCADE"), nullable=False, index=True
    )
    #: The fingerprint of the cookie. Empty: of an earlier version, where all visitors
    #: had one selection. Whoever says a name first takes it over.
    secret: Mapped[Optional[str]] = mapped_column(String(64), unique=True)
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    message: Mapped[str] = mapped_column(Text, nullable=False, default="")


class GalleryMark(Base):
    """What a visitor thinks of one photo."""

    __tablename__ = "gallery_marks"

    visitor_id: Mapped[int] = mapped_column(
        ForeignKey("gallery_visitors.id", ondelete="CASCADE"), primary_key=True
    )
    #: The place in `Gallery.photos`, from 1.
    number: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    chosen: Mapped[bool] = mapped_column(Boolean, nullable=False)
    stars: Mapped[int] = mapped_column(Integer, nullable=False)
    #: Version the visitor rated. Empty for unrated and legacy marks.
    version: Mapped[Optional[int]] = mapped_column(Integer)


class GalleryComment(Base):
    """What was written about a photo, or about the whole gallery."""

    __tablename__ = "gallery_comments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    gallery_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("galleries.id", ondelete="CASCADE"), nullable=False, index=True
    )
    number: Mapped[Optional[int]] = mapped_column(Integer)
    version: Mapped[Optional[int]] = mapped_column(Integer)
    #: Empty: written by the owner of the gallery.
    visitor_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("gallery_visitors.id", ondelete="CASCADE"), index=True
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    #: A place on the photo, see `Shape` in backend/share/rules.py.
    shape: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSON(none_as_null=True).with_variant(JSONB(none_as_null=True), "postgresql")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class EditVersion(Base):
    """All edits a photo had in a project, kept under a name."""

    __tablename__ = "edit_versions"
    __table_args__ = (
        UniqueConstraint("link_id", "name", name="uq_edit_versions_link_name"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    link_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("project_assets.link_id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    #: Same format as MetadataState.edits. Turning a photo changes both.
    edits: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AnalysisStatus(str, enum.Enum):
    WAITING = "waiting"
    DONE = "done"
    FAILED = "failed"


class AgentChat(Base):
    """A conversation with the assistant. Its requests are in `AgentTurn`."""

    __tablename__ = "agent_chats"
    __table_args__ = (Index("ix_agent_chats_user", "user_id", "updated_at"),)

    #: Chosen by the page, so that a request that is sent again finds its chat.
    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    #: From the first request, until the user gives it another one.
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    #: Where the list shows it. A request is about the page that is open, not this.
    project_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    archived_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    #: When the last request was asked.
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class AgentTurn(Base):
    """A request in a chat, and what the assistant did."""

    __tablename__ = "agent_turns"
    __table_args__ = (Index("ix_agent_turns_chat", "chat_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    #: Only requests of earlier versions have none, until the next start. Tables from
    #: then have no reference here, so the requests of a chat are deleted by name.
    chat_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("agent_chats.id", ondelete="CASCADE"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    request: Mapped[str] = mapped_column(Text, nullable=False)
    # What the page shows, see schemas.AgentAnswer.
    answer: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    # How each change is taken back, the first change first.
    undo: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False)
    # What the assistant needs to go on after an interruption: the lists it has found.
    memory: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSON(none_as_null=True), nullable=True, deferred=True
    )


class AgentOrder(Base):
    """Changes the assistant began on many photos. See services/agent_orders."""

    __tablename__ = "agent_orders"
    __table_args__ = (
        Index("ix_agent_orders_turn", "turn_id", "number"),
        Index("ix_agent_orders_user", "user_id", "worked_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    turn_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("agent_turns.id", ondelete="CASCADE"), nullable=False
    )
    #: The place among the orders of the answer.
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    #: What to do with each photo.
    action: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    #: What the chat says about it.
    words: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    #: The user has answered the question, or there was none.
    agreed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    worked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )


class AgentOrderPhoto(Base):
    """One photo of an order, whether it is done, and how it was before."""

    __tablename__ = "agent_order_photos"
    __table_args__ = (
        Index("ix_agent_order_photos_state", "order_id", "state", "number"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("agent_orders.id", ondelete="CASCADE"), primary_key=True
    )
    number: Mapped[int] = mapped_column(Integer, primary_key=True)
    #: Without a reference. The photo may be deleted for good before the chat is.
    asset_id: Mapped[uuid.UUID] = mapped_column(GUID, nullable=False)
    project_id: Mapped[Optional[uuid.UUID]] = mapped_column(GUID, nullable=True)
    #: See services/agent_orders.State.
    state: Mapped[str] = mapped_column(String(10), nullable=False, default="waiting")
    #: The adjustments, for orders that develop photos.
    before: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSON(none_as_null=True), nullable=True
    )
    after: Mapped[Optional[dict[str, Any]]] = mapped_column(
        JSON(none_as_null=True), nullable=True
    )


class PhotoAnalysis(Base):
    """What the AI found in a photo, or that it still has to look at it."""

    __tablename__ = "photo_analyses"
    __table_args__ = (
        # Finds the best photos of an account.
        Index("ix_photo_analyses_score", "user_id", "score", "asset_id"),
        # Open pages ask all the time how many photos wait.
        Index("ix_photo_analyses_state", "user_id", "status"),
        Index(
            UNEXPLAINED_ANALYSES,
            "user_id",
            "asset_id",
            sqlite_where=text(UNEXPLAINED),
            postgresql_where=text(UNEXPLAINED),
        ),
        # Together with the one of PhotoWords, finds descriptions without words.
        Index(
            "ix_photo_analyses_described",
            "asset_id",
            sqlite_where=text("description IS NOT NULL"),
            postgresql_where=text("description IS NOT NULL"),
        ),
    )

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[AnalysisStatus] = mapped_column(
        SAEnum(
            AnalysisStatus,
            name="analysisstatus",
            native_enum=False,
            values_callable=lambda enum_cls: [entry.value for entry in enum_cls],
            validate_strings=True,
        ),
        nullable=False,
        default=AnalysisStatus.WAITING,
        index=True,
    )
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # What somebody may search for, beside the words of the description.
    search_words: Mapped[Optional[list[str]]] = mapped_column(JSON, nullable=True)
    score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # What the score is based on, see photo_suggestions.opinion_of. Technique,
    # composition and subject have 0 to 100 each. Earlier versions kept only these.
    details: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    # Whether the owner would miss a photo of a phone, from 0 to 100. The reason is in
    # the details.
    discard: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # Quarters of a full turn, clockwise.
    turned: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    queued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    finished_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class PhotoVector(Base):
    """The meaning of a description, as numbers for the search."""

    __tablename__ = "photo_vectors"

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True
    )
    model: Mapped[str] = mapped_column(String(200), nullable=False)
    # Tells whether the description has changed since, see word_preparation.py.
    text_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    # 16-bit floats, of length 1 together.
    vector: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class PhotoLook(Base):
    """What a photo shows, in few bytes, and the photos that show nearly the same.

    Kept so that the library is compared once, and afterwards only what is new, see
    services/similar.py.
    """

    __tablename__ = "photo_looks"
    __table_args__ = (
        # What still waits is found at once, however large the library is.
        Index(
            "ix_photo_looks_waiting",
            "user_id",
            sqlite_where=text("compared IS 0"),
            postgresql_where=text("compared IS false"),
        ),
        Index("ix_photo_looks_group", "user_id", "group_id"),
    )

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # Empty if the photo cannot be described, and missing while its small picture is.
    look: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True)
    # The same for all photos of a group, and missing for a photo that is alone.
    group_id: Mapped[Optional[uuid.UUID]] = mapped_column(GUID, nullable=True)
    compared: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class PhotoWords(Base):
    """The words of a description in a form that the search counts quickly.

    The database deletes the row when a text changes, see photo_word_triggers.py.
    """

    __tablename__ = "photo_words"
    __table_args__ = (Index("ix_photo_words_version", "version", "asset_id"),)

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True
    )
    #: Rows of an earlier way to prepare them do not count, see services/photo_words.py.
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    sizes: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    words: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class PhotoScan(Base):
    """What the models on this computer did with a photo, or that it still waits."""

    __tablename__ = "photo_scans"
    __table_args__ = (
        Index("ix_photo_scans_waiting", "status", "queued_at"),
        Index(
            "ix_photo_scans_look",
            "user_id",
            "status",
            "with_things",
            "with_people",
            "people_look",
        ),
    )

    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[AnalysisStatus] = mapped_column(
        SAEnum(
            AnalysisStatus,
            name="scanstatus",
            native_enum=False,
            values_callable=lambda enum_cls: [entry.value for entry in enum_cls],
            validate_strings=True,
        ),
        nullable=False,
        default=AnalysisStatus.WAITING,
    )
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # What was looked for, as the user turns both on separately.
    with_things: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    with_people: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # In which way people were looked for, see `photo_scan.PEOPLE_LOOK`.
    people_look: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    # The other file of a RAW and JPEG pair, which has the things of both.
    same_as: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), nullable=True, index=True
    )
    queued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # Set until it is known whose the new faces are.
    faces_wait_since: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class Subject(Base):
    """One person, animal or thing that is in several photos."""

    __tablename__ = "subjects"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # Person, animal or thing.
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    # Empty for a group of faces nobody has named yet.
    name: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    hidden: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class PhotoThing(Base):
    """A person, an animal or a thing in a photo."""

    __tablename__ = "photo_things"
    __table_args__ = (
        Index("ix_photo_things_kind", "user_id", "label", "asset_id"),
        Index("ix_photo_things_subject", "subject_id", "asset_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    asset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("assets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # Person, animal, thing, or photo for the photo as a whole.
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    # As the detector names it. NULL if the user marked it.
    label: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    # Left, top, width and height as fractions, for the orientation of the file. Turning
    # the photo changes nothing here.
    box: Mapped[list[float]] = mapped_column(JSON, nullable=False)
    face_box: Mapped[Optional[list[float]]] = mapped_column(
        JSON(none_as_null=True), nullable=True
    )
    # A small or unclear face may join a person, but never starts one.
    face_clear: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Marked by the user, or found by a model.
    marked: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # The user does not want to see it. Kept, or the next scan would find it again.
    hidden: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    subject_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("subjects.id", ondelete="SET NULL"), nullable=True
    )
    # The user said so. The models never change that.
    confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class ThingVector(Base):
    """What a thing or a face looks like, as numbers that can be compared."""

    __tablename__ = "thing_vectors"

    thing_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("photo_things.id", ondelete="CASCADE"), primary_key=True
    )
    # Those of different models cannot be compared.
    model: Mapped[str] = mapped_column(String(40), primary_key=True)
    # 16-bit floats, of length 1 together.
    vector: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class ThingRefusal(Base):
    """The user said that this is not that person or thing."""

    __tablename__ = "thing_refusals"

    thing_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("photo_things.id", ondelete="CASCADE"), primary_key=True
    )
    subject_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("subjects.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class Helper(Base):
    """Another computer that takes work from this server."""

    __tablename__ = "helpers"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    #: Of its system: windows, linux or darwin.
    system: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    #: What it calculates with. Those of other versions get no work.
    version: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    source: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    paused: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ip_address: Mapped[Optional[str]] = mapped_column(String(45), nullable=True)
    #: Of its network card, to wake it.
    hardware_address: Mapped[Optional[str]] = mapped_column(String(17), nullable=True)
    #: Whether the server may wake it on its own.
    wakes: Mapped[Optional[bool]] = mapped_column(Boolean, nullable=True)
    woken_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class HelperWork(Base):
    """How one helper does with one kind of work."""

    __tablename__ = "helper_work"

    helper_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("helpers.id", ondelete="CASCADE"), primary_key=True
    )
    kind: Mapped[str] = mapped_column(String(20), primary_key=True)
    #: Chosen by the owner.
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    #: When it had room for this and asked, and when it finished something.
    asked_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    done_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    #: Failures in a row. After some of them, it gets nothing for a while.
    failures: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    rests_until: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    problem: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class Lease(Base):
    """Who works on what, and until when. Gone as soon as the work is done."""

    __tablename__ = "leases"
    __table_args__ = (UniqueConstraint("kind", "subject_id", name="uq_leases_subject"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    subject_id: Mapped[uuid.UUID] = mapped_column(GUID, nullable=False)
    #: NULL for this server itself.
    helper_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("helpers.id", ondelete="CASCADE"), nullable=True, index=True
    )
    #: What the work depends on. The result is only stored if it is still so.
    details: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    #: Extended while somebody works on it, but never beyond the end.
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class StorageAgent(Base):
    """A storage at another place that has the originals, such as a NAS at home."""

    __tablename__ = "storage_agents"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    #: Its private part never leaves the other place.
    public_key: Mapped[str] = mapped_column(Text, nullable=False)
    #: Of its folder. The same folder can be connected again, another one cannot.
    folder_mark: Mapped[str] = mapped_column(String(64), nullable=False)
    #: The first one, which the originals are fetched from. Others only have copies.
    is_main: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    #: What the storage has fixed before it knew `number`, see `services/home_words.py`.
    commitment: Mapped[str] = mapped_column(String(64), nullable=False)
    #: Of this server, made for this connection.
    number: Mapped[str] = mapped_column(String(64), nullable=False)
    #: Null until the storage has shown its own number.
    words: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    #: When the owner has compared the words. Nothing is sent before.
    confirmed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    system: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    version: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    ip_address: Mapped[Optional[str]] = mapped_column(String(45), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    #: What it says about itself: free space, its limits, what waits for somebody.
    status: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    #: Name of the last backup of the database that it has, and when it got it.
    last_backup: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    last_backup_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class HomeCopy(Base):
    """An original as a storage at home has it. Stays when the photo is deleted, until
    the file there has been put aside."""

    __tablename__ = "home_copies"
    __table_args__ = (
        Index("ix_home_copies_checked", "agent_id", "checked_at"),
        Index("ix_home_copies_here", "agent_id", "here", "stored_at"),
        # A new photo must not get a name that a file there still has.
        Index("ix_home_copies_key", text("lower(key)")),
        Index("ix_home_copies_target", text("lower(target)")),
    )

    agent_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("storage_agents.id", ondelete="CASCADE"), primary_key=True
    )
    #: On purpose without a foreign key.
    asset_id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True)
    #: Where it is there. Differs from the photo until it was moved there as well.
    key: Mapped[str] = mapped_column(Text, nullable=False)
    #: Where it may be as well, while nobody knows whether it was moved.
    target: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    #: Of the file as it was sent, which can differ from that of the photo.
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    stored_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    checked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    #: Whether this server has the file as well. Only kept for the main storage.
    here: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    #: Whether its .xmp file there is as new as the one here.
    noted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    #: missing or damaged, as the last check has found.
    problem: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)


class WorkTrouble(Base):
    """Work that did not succeed at once. Gone as soon as it does."""

    __tablename__ = "work_troubles"

    kind: Mapped[str] = mapped_column(String(20), primary_key=True)
    subject_id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True)
    #: How often a helper failed or disappeared, and which one did last.
    tries: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    helper_id: Mapped[Optional[uuid.UUID]] = mapped_column(GUID, nullable=True)
    #: The server could not do it either.
    failed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class WorkDay(Base):
    """How much was done on a day, for the page about the devices."""

    __tablename__ = "work_days"

    day: Mapped[str] = mapped_column(String(10), primary_key=True)
    kind: Mapped[str] = mapped_column(String(20), primary_key=True)
    #: The id of the helper, or "server".
    worker: Mapped[str] = mapped_column(String(36), primary_key=True)
    done: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    #: How long one took lately, from taking it to its result.
    seconds: Mapped[float] = mapped_column(Float, nullable=False, default=0)


class ExportJobStatus(str, enum.Enum):
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class ExportJob(Base):
    __tablename__ = "export_jobs"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    # NULL for photos of the library.
    project_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=True, index=True
    )
    photo_ids: Mapped[list[str]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"),
        nullable=False,
    )
    settings: Mapped[dict[str, Any]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"),
        nullable=False,
    )
    status: Mapped[ExportJobStatus] = mapped_column(
        SAEnum(
            ExportJobStatus,
            name="exportjobstatus",
            native_enum=False,
            values_callable=lambda enum_cls: [entry.value for entry in enum_cls],
            validate_strings=True,
        ),
        nullable=False,
        default=ExportJobStatus.QUEUED,
    )
    progress: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_photos: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    exported_files: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    artifact_path: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    artifact_filename: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    artifact_size: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    #: "waiting" or "done", if it goes to the storage at home.
    home_state: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    # Names of photos that could not be read and are missing in the export.
    skipped: Mapped[Optional[list[str]]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    started_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    finished_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class Rendering(Base):
    """A photo of an export while a helper could render it. Gone after the export."""

    __tablename__ = "renderings"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("export_jobs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    asset_id: Mapped[uuid.UUID] = mapped_column(GUID, nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    #: The file that the export waits for.
    target: Mapped[str] = mapped_column(Text, nullable=False)
    state: Mapped[str] = mapped_column(String(10), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Making(Base):
    """A film or a merged photo while a helper could make it. Gone afterwards."""

    __tablename__ = "makings"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    #: film or merge
    task: Mapped[str] = mapped_column(String(10), nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    #: Where the files are that it is made from.
    files: Mapped[dict[str, str]] = mapped_column(JSON, nullable=False)
    target: Mapped[str] = mapped_column(Text, nullable=False)
    state: Mapped[str] = mapped_column(String(10), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class BulkImageExport(Base):
    __tablename__ = "bulk_image_exports"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    asset_ids: Mapped[list[str]] = mapped_column(
        JSON().with_variant(JSONB, "postgresql"),
        nullable=False,
    )
    status: Mapped[ExportJobStatus] = mapped_column(
        SAEnum(
            ExportJobStatus,
            name="exportjobstatus",
            native_enum=False,
            values_callable=lambda enum_cls: [entry.value for entry in enum_cls],
            validate_strings=True,
        ),
        nullable=False,
        default=ExportJobStatus.QUEUED,
    )
    progress: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    processed_files: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_files: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    artifact_path: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    artifact_filename: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    artifact_size: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    date_basis: Mapped[str] = mapped_column(
        String(32), nullable=False, default="capture-date"
    )
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    started_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    finished_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


def _note_time(column: str) -> Callable[..., None]:
    def note(state: MetadataState, value: Any, before: Any, _event: Any) -> None:
        if value != before:
            setattr(state, column, _now())

    return note


# When two devices changed the same photo, these times decide.
for _name in ("rating", "color_label", "picked", "rejected"):
    event.listen(getattr(MetadataState, _name), "set", _note_time("marked_at"))
event.listen(MetadataState.edits, "set", _note_time("edited_at"))


#: Made once, as almost every query of the application needs them.
_ONLY_PRESENT = (
    with_loader_criteria(Asset, Asset.trashed_at.is_(None), include_aliases=True),
    with_loader_criteria(
        ProjectAsset, ProjectAsset.removed_at.is_(None), include_aliases=True
    ),
)


@event.listens_for(Session, "do_orm_execute")
def _hide_deleted(state: ORMExecuteState) -> None:
    """Leave out photos in the trash and links of removed photos in every select.

    Queries that need them set the execution option `include_deleted`.
    """
    if (
        state.is_select
        and not state.is_column_load
        and not state.execution_options.get("include_deleted")
    ):
        state.statement = state.statement.options(*_ONLY_PRESENT)
