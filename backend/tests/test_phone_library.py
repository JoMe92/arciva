"""The local library of the app for phones answers like this server.

`fixtures/phone_library.json` has questions and the answers of the server. This test asks
the server. `frontend/src/shared/library/__tests__/answers.test.ts` asks the library in
the interface the same, and compares with the same answers. So neither needs the other to
run, and a change on one side fails until the other one follows.

After a change of the server that is meant, write the answers again:
`ARCIVA_RECORD=1 pytest tests/test_phone_library.py`
"""

import json
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from sqlalchemy import select

from backend.app import models

FILE = Path(__file__).parent / "fixtures" / "phone_library.json"

#: Different at each run, or made of files that this test does not have. It counts
#: whether there is a value.
CHANGING = {
    "created_at",
    "updated_at",
    "linked_at",
    "last_modified",
    "until",
    "link_id",
    "sha256",
}
START = datetime(2026, 6, 10, tzinfo=timezone.utc)
TIME = re.compile(r"\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC")
KNOWN = re.compile(r"([0-9a-f])\1{7}-0000-4000-a000-0{12}")
UNIFORM_ID = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")


def plain(value, name: str = ""):
    """An answer without what is different at each run."""
    if isinstance(value, dict):
        return {key: plain(part, key) for key, part in value.items()}
    if isinstance(value, list):
        return [plain(part, name) for part in value]
    if not isinstance(value, str):
        return value
    if name in CHANGING or name.endswith("_url") or name == "cover_thumb":
        return "*"
    if UNIFORM_ID.fullmatch(value) and not KNOWN.fullmatch(value):
        return "*"
    return TIME.sub("*", value)


FORMATS = {".jpg": "JPEG", ".dng": "RAW", ".mp4": "MP4", ".png": "PNG"}


def with_times(text: str) -> str:
    now = datetime.now(timezone.utc)
    return text.replace('"NOW"', f'"{now.isoformat()}"').replace(
        '"HOUR AGO"', f'"{(now - timedelta(hours=1)).isoformat()}"'
    )


@pytest.fixture
def own_account(app):
    # Not at the top: the app must get the login of the tests.
    from backend.app import photo_owner, security

    user_id = uuid.uuid4()

    async def current():
        photo_owner.begin(user_id)
        return models.User(id=user_id, email="phone@example.com", is_owner=False)

    app.dependency_overrides[security.get_current_user] = current
    yield user_id
    del app.dependency_overrides[security.get_current_user]


@pytest.mark.asyncio
async def test_the_answers_for_phones_are_those_of_the_server(
    client, TestSessionLocal, own_account
):
    known = json.loads(FILE.read_text())
    async with TestSessionLocal() as db:
        db.add(
            models.User(
                id=own_account, email=f"{own_account}@example.com", password_hash="x"
            )
        )
        await db.flush()
        for photo in known["photos"]:
            db.add(
                models.Asset(
                    id=uuid.UUID(photo["id"]),
                    user_id=own_account,
                    original_filename=photo["name"],
                    mime=photo["type"],
                    size_bytes=1000,
                    format=FORMATS[Path(photo["name"]).suffix.lower()],
                    sha256=uuid.uuid4().hex * 2,
                    status=models.AssetStatus.READY,
                    width=photo["width"],
                    height=photo["height"],
                    taken_at=datetime.fromisoformat(f"{photo['taken']}+00:00"),
                    created_at=datetime.fromisoformat(photo["added"]),
                    source="phone",
                )
            )
        await db.commit()

    taken = {photo["id"]: photo["taken"] for photo in known["photos"]}
    stamped = set()

    async def stamp() -> None:
        """SQLite only knows whole seconds, so photos would have no order. And the
        database of the tests lacks the trigger that copies the date of a photo."""
        async with TestSessionLocal() as db:
            links = await db.scalars(
                select(models.ProjectAsset)
                .where(models.ProjectAsset.user_id == own_account)
                .order_by(models.ProjectAsset.asset_id)
            )
            for link in links:
                if link.id not in stamped:
                    stamped.add(link.id)
                    link.added_at = START + timedelta(seconds=len(stamped))
                    link.photo_date = datetime.fromisoformat(
                        f"{taken[str(link.asset_id)]}+00:00"
                    )
            versions = await db.scalars(
                select(models.EditVersion).where(
                    models.EditVersion.link_id.in_(stamped)
                )
            )
            for version in versions:
                if version.id not in stamped:
                    stamped.add(version.id)
                    version.created_at = START + timedelta(seconds=len(stamped))
            await db.commit()

    asked = []
    for question in known["questions"]:
        body = question.get("body")
        answer = await client.request(
            question["method"],
            question["path"],
            content=with_times(json.dumps(body)) if body is not None else None,
            headers={"Content-Type": "application/json"},
        )
        if question["method"] != "GET":
            await stamp()
        content = plain(answer.json()) if answer.content else None
        asked.append(
            {
                **{k: v for k, v in question.items() if k not in ("status", "answer")},
                "status": answer.status_code,
                "answer": content,
            }
        )

    if os.environ.get("ARCIVA_RECORD"):
        text = json.dumps({**known, "questions": asked}, indent=1, ensure_ascii=False)
        FILE.write_text(text + "\n")
    for now, before in zip(asked, known["questions"], strict=True):
        if not os.environ.get("ARCIVA_RECORD"):
            assert now == before, now["name"]
