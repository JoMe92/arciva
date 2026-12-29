import asyncio
import os
from pathlib import Path
import tempfile
import sys
from pathlib import Path as _P

import asyncpg
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from pydantic import SecretStr
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    create_async_engine,
    async_sessionmaker,
    AsyncSession,
)

# Ensure repository root is on sys.path so 'backend' package resolves
_REPO_ROOT = str(_P(__file__).resolve().parents[2])
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

# Where `packaging/fetch_tools.py` and `tools/setup_worktree.py` put it.
_EXIFTOOL = Path(_REPO_ROOT, "packaging", "tools", "exiftool")
if _EXIFTOOL.is_dir():
    os.environ["PATH"] = os.pathsep.join([str(_EXIFTOOL), os.environ.get("PATH", "")])

# A folder for each run, so that two checkouts can be tested at the same time.
_OWN_FOLDER = tempfile.TemporaryDirectory(prefix="arciva-tests-")
_DEFAULT_DB_PATH = Path(_OWN_FOLDER.name) / "app.db"
#: The name of this process if pytest-xdist runs the tests in several.
_WORKER = os.environ.get("PYTEST_XDIST_WORKER", "")
if _WORKER:
    # Without this, all of them would get those that the first process has set.
    del os.environ["APP_DB_PATH"], os.environ["APP_MEDIA_ROOT"]
os.environ.setdefault("APP_DB_PATH", str(_DEFAULT_DB_PATH))
os.environ.setdefault("APP_MEDIA_ROOT", str(Path(_OWN_FOLDER.name) / "media"))


def _database_of_this_worker(address: str) -> str:
    """An empty PostgreSQL database next to the given one: the tests delete tables."""
    url = make_url(address)
    name = f"{url.database}_{_WORKER}"

    async def create() -> None:
        connection = await asyncpg.connect(
            host=url.host,
            port=url.port or 5432,
            user=url.username,
            password=url.password,
            database=url.database,
        )
        try:
            await connection.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
            # Another worker may copy the usual template at the same moment.
            await connection.execute(f'CREATE DATABASE "{name}" TEMPLATE template0')
        finally:
            await connection.close()

    asyncio.run(create())
    return url.set(database=name).render_as_string(hide_password=False)


if _WORKER:
    for _variable in ("TEST_DATABASE_URL", "TEST_POSTGRESQL_URL"):
        if os.environ.get(_variable):
            os.environ[_variable] = _database_of_this_worker(os.environ[_variable])

#: An empty PostgreSQL database, in which the tests may delete everything. Without it,
#: they use SQLite.
_POSTGRESQL = os.environ.get("TEST_DATABASE_URL", "")
if _POSTGRESQL:
    # Some expressions are chosen when the modules are imported.
    os.environ["DATABASE_URL"] = _POSTGRESQL

"""Pytest fixtures for backend tests with isolated settings and DB."""


def pytest_collection_modifyitems(items):
    if not _POSTGRESQL:
        return
    # A connection to PostgreSQL stays with its loop, and making one takes long.
    for item in items:
        if pytest_asyncio.is_async_test(item):
            item.add_marker(pytest.mark.asyncio(loop_scope="session"), append=False)


@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(autouse=True)
def own_lock_for_names(monkeypatch):
    # Each test has its own event loop. A lock stays with the first one in which
    # two photos wait for it, and fails in all others.
    from backend.app.services import original_places, shared_work

    monkeypatch.setattr(original_places, "_choosing", asyncio.Lock())
    monkeypatch.setattr(shared_work, "_handing_out", asyncio.Lock())


@pytest.fixture(autouse=True)
def own_connection_for_jobs(monkeypatch):
    # Otherwise, a test gets the replacement for Redis of an earlier one.
    from backend.app.services import jobs

    monkeypatch.setattr(jobs, "_pool", None)


@pytest.fixture(scope="session")
def temp_fs_root(tmp_path_factory):
    root = tmp_path_factory.mktemp("filestore")
    (root / "uploads").mkdir()
    (root / "originals").mkdir()
    (root / "derivatives").mkdir()
    (root / "exports").mkdir()
    return root


@pytest.fixture(scope="session")
def test_settings(temp_fs_root):
    db_path = _DEFAULT_DB_PATH
    db_url = _POSTGRESQL or f"sqlite+aiosqlite:///{db_path}"

    class _S:
        # minimal attributes used by the app
        app_env = "test"
        secret_key = "test"
        allowed_origins = ["*"]
        app_db_path = str(db_path)
        app_media_root = str(temp_fs_root)
        database_url = db_url
        redis_url = "redis://127.0.0.1:6379/0"
        fs_root = str(temp_fs_root)
        fs_uploads_dir = str(temp_fs_root / "uploads")
        originals_dir = ""
        fs_originals_dir = str(temp_fs_root / "originals")
        fs_derivatives_dir = str(temp_fs_root / "derivatives")
        fs_exports_dir = str(temp_fs_root / "exports")
        max_upload_mb = 5
        max_catalog_mb = 5
        worker_concurrency = 1
        logs_dir = str(temp_fs_root / "logs")
        exiftool_path = "exiftool"
        edit_models_dir = str(temp_fs_root / "models")
        use_graphics_card = False
        export_retention_hours = 24
        trash_retention_days = 30
        backup_dir = ""
        backup_interval_hours = 24
        ai_program = "claude"
        ai_photos_at_once = 2
        map_tiles_url = ""
        map_tiles_attribution = ""
        claude_path = "claude-of-the-tests"
        claude_model = "test-model"
        claude_chat_model = "test-chat-model"
        codex_path = "codex-of-the-tests"
        codex_model = ""
        claude_search_model = "test-search-model"
        codex_search_model = ""
        ai_config_root = str(temp_fs_root / "ai")
        setup_code = SecretStr("")
        allowed_hosts = ""
        client_address_header = ""
        require_second_factor = False
        max_requests_per_minute = 0
        max_storage_gb_per_account = 0
        max_megapixels = 250

    # Ensure env var points to test DB before importing app modules
    os.environ["APP_DB_PATH"] = _S.app_db_path
    os.environ["APP_MEDIA_ROOT"] = _S.app_media_root
    # Tests never ask a real service, even if the developer has a key.
    os.environ["AI_SERVICE_KEY"] = ""
    return _S()


@pytest_asyncio.fixture(scope="session")
async def test_engine(test_settings):
    engine = create_async_engine(
        test_settings.database_url, echo=False, pool_pre_ping=True
    )
    # create schema (ensure models are imported so metadata is populated)
    from backend.app.db import Base, configure
    import backend.app.models  # noqa: F401

    configure(engine)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest.fixture(scope="session")
def TestSessionLocal(test_engine):
    return async_sessionmaker(test_engine, expire_on_commit=False, class_=AsyncSession)


@pytest_asyncio.fixture(scope="module", autouse=True)
async def mock_user(test_engine, TestSessionLocal):
    """The only account, in a database without the data of other files.

    With several processes, nobody knows which files ran before in the same one.
    """
    import uuid
    from backend.app import models
    from backend.app.db import Base

    async with test_engine.begin() as connection:
        if connection.dialect.name == "sqlite":
            await connection.execute(text("PRAGMA defer_foreign_keys = ON"))
        for table in reversed(Base.metadata.sorted_tables):
            await connection.execute(table.delete())
    async with TestSessionLocal() as session:
        session.add(
            models.User(
                id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
                email="test@example.com",
                password_hash="mock",
                is_owner=True,
            )
        )
        await session.commit()


@pytest.fixture(scope="session")
def app(test_settings, TestSessionLocal, test_engine):
    # Monkeypatch get_settings and get_db before creating the app
    from backend.app import deps as deps_module
    from backend.app import db as db_module
    from backend.app import schema_utils

    # override settings cache by replacing function to return our object
    def _get_settings_override():
        return test_settings

    deps_module.get_settings.cache_clear()  # type: ignore[attr-defined]
    deps_module.get_settings = _get_settings_override  # type: ignore[assignment]

    # override DB dependency to use the test session
    async def _get_db_override() -> AsyncSession:
        async with TestSessionLocal() as session:
            yield session

    # Ensure all modules reuse the test engine/session factory instead of a
    # global one
    db_module.SessionLocal = TestSessionLocal  # type: ignore[assignment]
    db_module.engine = test_engine  # type: ignore[assignment]
    schema_utils.async_engine = test_engine  # type: ignore[assignment]

    # Services that spin up their own sessions (e.g. background tasks)
    from backend.app.services import export_jobs, galleries

    export_jobs.SessionLocal = TestSessionLocal  # type: ignore[assignment]
    galleries.SessionLocal = TestSessionLocal  # type: ignore[assignment]

    # override get_current_user
    from backend.app import photo_owner, security
    from backend.app import models
    import uuid

    async def _get_current_user_override():
        # Return the same user created by mock_user fixture
        user_id = uuid.UUID("12345678-1234-5678-1234-567812345678")
        # As `resolve_session` does.
        photo_owner.begin(user_id)
        return models.User(
            id=user_id,
            email="test@example.com",
            password_hash="mock",
            is_owner=True,
        )

    security.get_current_user = _get_current_user_override
    # Most tests do not log in.
    security.has_signed_session = lambda _: True

    # Import here after overrides so modules see test settings
    from backend.app.main import create_app

    application = create_app()
    # Not replaced in the module: what a test file imported before would keep the real
    # one, and a request would get two sessions.
    application.dependency_overrides[db_module.get_db] = _get_db_override
    return application


@pytest_asyncio.fixture
async def client(app):
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac


@pytest_asyncio.fixture
async def db_session(TestSessionLocal):
    async with TestSessionLocal() as session:
        yield session


@pytest.fixture(autouse=True)
def no_orientation_model(monkeypatch):
    """A developer may have the model, which would turn the photos of other tests."""
    from backend.app.services import upright

    monkeypatch.setattr(upright, "is_available", lambda: False)


@pytest.fixture(scope="session", autouse=True)
def fast_passwords():
    """Slow on purpose, which only protects real passwords. Gives the real one."""
    from argon2 import PasswordHasher
    from backend.app import security

    real = security._PASSWORD_HASHER
    with pytest.MonkeyPatch.context() as patch:
        fast = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
        patch.setattr(security, "_PASSWORD_HASHER", fast)
        # Made with the hasher of its first use.
        security._unknown_hash.cache_clear()
        yield real


@pytest.fixture(autouse=True)
def no_answers_of_other_tests():
    from backend.app.services import search_answers

    search_answers.forget_all()


@pytest.fixture(autouse=True)
def no_attempts_of_other_tests():
    from backend.app.services import attempts

    attempts.forget_all()
