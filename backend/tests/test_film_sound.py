"""Videos and music in films."""

from __future__ import annotations

import asyncio
import threading
from fractions import Fraction
from io import BytesIO
from pathlib import Path
from uuid import UUID, uuid4

import av
import numpy as np
import pytest
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app import models
from backend.app.decoding import SOUND_RATE, pool
from backend.app.deps import get_settings
from backend.app.services import creation_film, creations, export_jobs
from backend.tests.test_creation_film import _frames, _middle
from backend.tests.test_creations import (  # noqa: F401  fixture
    URL,
    _create,
    _draft,
    _export,
    _photo,
    _text,
    as_other_user,
)
from backend.tests.test_image_pipeline import _jpeg, add_photo  # noqa: F401  fixture

RED, BLUE = (200, 30, 30), (30, 30, 200)
SOUNDS = "/v1/sounds"


@pytest.fixture(autouse=True)
def end_processes():
    yield
    pool.end_all()


def _tone(pitch: int, seconds: float) -> av.AudioFrame:
    time = np.arange(round(seconds * SOUND_RATE)) / SOUND_RATE
    wave = np.rint(8000 * np.sin(2 * np.pi * pitch * time)).astype(np.int16)
    frame = av.AudioFrame.from_ndarray(
        np.repeat(wave, 2).reshape(1, -1), format="s16", layout="stereo"
    )
    frame.sample_rate = SOUND_RATE
    return frame


def _song(
    pitch: int = 440,
    seconds: float = 2,
    title: str | None = None,
    kind: str = "flac",
    codec: str = "flac",
) -> bytes:
    buffer = BytesIO()
    with av.open(buffer, "w", format=kind) as file:
        if title:
            file.metadata["title"] = title
        stream = file.add_stream(codec, rate=SOUND_RATE, layout="stereo")
        file.mux(stream.encode(_tone(pitch, seconds)))
        file.mux(stream.encode())
    return buffer.getvalue()


def _clip(pitch: int | None = 1500, turned: int = 0) -> bytes:
    """Red for a second, then blue for a second, with 10 pictures a second."""
    buffer = BytesIO()
    with av.open(buffer, "w", format="mp4") as file:
        stream = file.add_stream("libx264", rate=10)
        stream.width, stream.height, stream.pix_fmt = 320, 240, "yuv420p"
        stream.set_display_rotation(turned) if turned else None
        voice = file.add_stream("aac", rate=SOUND_RATE, layout="stereo")
        for number in range(20):
            color = RED if number < 10 else BLUE
            pixels = np.full((240, 320, 3), color, np.uint8)
            file.mux(stream.encode(av.VideoFrame.from_ndarray(pixels, "rgb24")))
        file.mux(stream.encode())
        if pitch:
            file.mux(voice.encode(_tone(pitch, 2)))
            file.mux(voice.encode())
    return buffer.getvalue()


def _heard(film: bytes) -> np.ndarray:
    with av.open(BytesIO(film)) as file:
        parts = [f.to_ndarray()[0] for f in file.decode(audio=0)]
    return np.concatenate(parts)


def _strength(sound: np.ndarray, pitch: int, start: float, seconds=0.4) -> float:
    """How loud a pitch is at a moment."""
    part = sound[round(start * SOUND_RATE) :][: round(seconds * SOUND_RATE)]
    time = np.arange(len(part)) / SOUND_RATE
    return float(abs((part * np.exp(-2j * np.pi * pitch * time)).mean()))


async def _video(add, TestSessionLocal, content: bytes) -> models.Asset:
    asset = await add(content, "clip.mp4")
    async with TestSessionLocal() as db:
        (await db.get(models.Asset, asset.id)).format = "MP4"
        await db.commit()
    return asset


async def _upload(client, content: bytes, name="Our song.flac") -> dict:
    answer = await client.post(SOUNDS, params={"name": name}, content=content)
    assert answer.status_code == 201, answer.text
    return answer.json()


def _film(*pages: list[dict], music: dict | None = None, **film) -> dict:
    draft = _draft(*pages, size=(320, 240, "px"))
    draft["kind"] = "film"
    draft["document"]["film"] = {
        "seconds": 1,
        "transition": "none",
        "motion": False,
        "music": music,
        **film,
    }
    return draft


PLACE = {"width": 320, "height": 240}


@pytest.mark.asyncio
async def test_a_video_plays_in_a_film(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    video = await _video(add_photo, TestSessionLocal, _clip())
    photo = await add_photo(_jpeg())
    draft = _film(
        [_photo(video.id, start=0.5, **PLACE), _photo(photo.id, width=40, height=40)],
        [_photo(photo.id, **PLACE)],
    )
    draft["document"]["pages"][0]["seconds"] = 3
    made = await _create(client, draft)
    assert {p["video"] for p in made["photos"]} == {True, False}
    _, film = await _export(client, draft, "MP4")
    frames = _frames(BytesIO(film))
    assert len(frames) == 120
    assert np.abs(_middle(frames[13]) - RED).max() < 12
    assert np.abs(_middle(frames[17]) - BLUE).max() < 12
    # The video ends after 1.5 seconds, and its last picture stays.
    assert np.abs(_middle(frames[88]) - BLUE).max() < 12
    # The photo lies on it all the time.
    assert np.abs(frames[2][20, 20].astype(int) - RED).max() > 40
    sound = _heard(film)
    assert abs(len(sound) / SOUND_RATE - 4) < 0.1
    assert _strength(sound, 1500, 0.5) > 0.05
    assert _strength(sound, 1500, 2) < 0.001


@pytest.mark.asyncio
async def test_texts_on_a_video_look_as_on_a_photo(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    video = await _video(add_photo, TestSessionLocal, _clip(None))
    text = _text("Hello", color="#ffffff", size=80, width=320, height=100)
    red = BytesIO()
    Image.new("RGB", (320, 240), RED).save(red, "JPEG", quality=95)
    photo = await add_photo(red.getvalue(), "red.jpg")
    seen = []
    for below in (video, photo):
        draft = _film([_photo(below.id, **PLACE), text])
        _, film = await _export(client, draft, "MP4")
        seen.append(_frames(BytesIO(film))[5].astype(int))
    assert seen[0][:100].min(axis=2).max() > 235
    # Also at the edges of the letters.
    assert np.percentile(np.abs(seen[0] - seen[1]), 99.9) < 15


@pytest.mark.asyncio
async def test_a_video_on_its_side(client, add_photo, TestSessionLocal):  # noqa: F811
    video = await _video(add_photo, TestSessionLocal, _clip(None, turned=90))
    place = {**PLACE, "fill": False}
    _, film = await _export(client, _film([_photo(video.id, **place)]), "MP4")
    frame = _frames(BytesIO(film))[5].astype(int)
    assert np.abs(frame[120, 160] - RED).max() < 12
    assert frame[120, 40].min() > 240 and frame[120, 280].min() > 240


@pytest.mark.asyncio
async def test_music_is_quieter_behind_a_video(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    video = await _video(add_photo, TestSessionLocal, _clip())
    photo = await add_photo(_jpeg())
    song = await _upload(client, _song(title="Summer rain"))
    assert (song["title"], song["seconds"]) == ("Summer rain", 2)
    draft = _film(
        [_photo(photo.id, **PLACE)],
        [_photo(video.id, volume=0.5, **PLACE)],
        [_photo(photo.id, **PLACE)],
        music={"sound_id": song["id"], "volume": 1},
        seconds=2,
    )
    draft["document"]["pages"][2]["seconds"] = 4
    _, film = await _export(client, draft, "MP4")
    sound = _heard(film)
    alone = _strength(sound, 440, 1)
    assert alone > 0.1
    assert _strength(sound, 1500, 1) < 0.001
    behind = _strength(sound, 440, 3)
    assert 0.1 < behind / alone < 0.3
    assert _strength(sound, 1500, 3) > 0.05
    # The song has begun again, and becomes quiet at the end.
    assert _strength(sound, 440, 5) == pytest.approx(alone, rel=0.1)
    assert _strength(sound, 440, 7.8, 0.15) < alone * 0.15


@pytest.mark.asyncio
async def test_a_silent_film_has_no_sound(client, add_photo):  # noqa: F811
    photo = await add_photo(_jpeg())
    _, film = await _export(client, _film([_photo(photo.id)]), "MP4")
    with av.open(BytesIO(film)) as file:
        assert not file.streams.audio


@pytest.mark.asyncio
async def test_what_a_film_cannot_have(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    video = await _video(add_photo, TestSessionLocal, _clip(None))

    async def refused(draft: dict) -> str:
        made = await _create(client, draft)
        answer = await client.post(
            f"{URL}/{made['id']}/exports", json={"format": "MP4"}
        )
        assert answer.status_code == 409
        return answer.json()["detail"]

    assert "Page 2" in await refused(_film([_photo(video.id)], [_photo(video.id)] * 2))
    song = await _upload(client, _song())
    draft = _film([_photo(video.id)], music={"sound_id": song["id"]})
    assert (await client.delete(f"{SOUNDS}/{song['id']}")).status_code == 204
    assert "music was deleted" in await refused(draft)


@pytest.mark.asyncio
async def test_a_damaged_video_is_named(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    video = await _video(add_photo, TestSessionLocal, b"no video")
    made = await _create(client, _film([_photo(video.id)]))
    answer = await client.post(f"{URL}/{made['id']}/exports", json={"format": "MP4"})
    job = (await client.get(f"/v1/export-jobs/{answer.json()['job_id']}")).json()
    assert job["status"] == "failed"
    assert "page 1 could not be read" in job["error_message"]


@pytest.mark.asyncio
async def test_music_of_an_account(  # noqa: F811
    client, add_photo, as_other_user, TestSessionLocal  # noqa: F811
):
    content = _song()
    song = await _upload(client, content, "Folder\\Our song.flac")
    assert song["title"] == "Our song"
    # The same file is not kept twice.
    assert (await _upload(client, content))["id"] == song["id"]
    played = await client.get(
        f"{SOUNDS}/{song['id']}/file", headers={"Range": "bytes=0-9"}
    )
    assert (played.status_code, played.content) == (206, content[:10])
    folder = Path(get_settings().fs_root) / "sounds"
    assert len(list(folder.rglob(f"{song['id']}*"))) == 1
    assert not list(folder.rglob("*.part"))

    other = as_other_user()
    assert (await client.get(SOUNDS)).json() == []
    assert (await client.get(f"{SOUNDS}/{song['id']}/file")).status_code == 404
    assert (await client.delete(f"{SOUNDS}/{song['id']}")).status_code == 404
    # Nor can it be used in a film of this account.
    photo = await add_photo(_jpeg())
    async with TestSessionLocal() as db:
        (await db.get(models.Asset, photo.id)).user_id = other
        await db.commit()
    draft = _film([_photo(photo.id)], music={"sound_id": song["id"]})
    made = await _create(client, draft)
    refused = await client.post(f"{URL}/{made['id']}/exports", json={"format": "MP4"})
    assert refused.status_code == 409 and "music" in refused.json()["detail"]
    assert (await _upload(client, content))["id"] != song["id"]


@pytest.mark.asyncio
async def test_no_file_without_an_entry(client, monkeypatch):
    folder = Path(get_settings().fs_root) / "sounds"

    def files() -> set[Path]:
        return {path for path in folder.rglob("*") if path.is_file()}

    song = await _upload(client, _song(300), "Rain\0.flac")
    # PostgreSQL refuses such characters.
    assert song["title"] == "Rain"
    before = files()

    async def broken(_):
        raise OSError("the database is gone")

    with monkeypatch.context() as patch:
        patch.setattr(AsyncSession, "commit", broken)
        sent = await client.post(
            SOUNDS, params={"name": "song.flac"}, content=_song(310)
        )
    assert sent.status_code == 500
    assert files() == before
    # After a restore, the entry is there without its file.
    (path,) = folder.rglob(f"{song['id']}*")
    path.unlink()
    assert (await _upload(client, _song(300)))["id"] == song["id"]
    assert path.read_bytes() == _song(300)


@pytest.mark.asyncio
async def test_only_music_is_kept(client):
    async def answer(name: str, content: bytes) -> int:
        sent = await client.post(SOUNDS, params={"name": name}, content=content)
        return sent.status_code

    before = (await client.get(SOUNDS)).json()
    assert await answer("song.exe", _song()) == 415
    assert await answer("song.mp3", b"not a song") == 422
    # FFmpeg could read it, but it is nothing that Arciva accepts.
    assert await answer("song.mp3", _song(kind="aiff", codec="pcm_s16be")) == 422
    assert (await client.get(SOUNDS)).json() == before
    assert (await client.get(f"{SOUNDS}/{uuid4()}/file")).status_code == 404


def test_reading_can_stop_in_the_middle(tmp_path: Path):
    path = tmp_path / "song.flac"
    path.write_bytes(_song(seconds=20))
    request = {"operation": "sound", "start": 0, "seconds": 20}
    for _ in range(pool._MOST_PROCESSES + 1):
        parts = pool.stream("sounds", path, request)
        next(parts)
        parts.close()
    whole = b"".join(data for _, data in pool.stream("sounds", path, request))
    assert len(whole) == 20 * SOUND_RATE * 4
    later = {**request, "start": 5.25, "seconds": 1}
    part = b"".join(data for _, data in pool.stream("sounds", path, later))
    begin = round(5.25 * SOUND_RATE) * 4
    assert part == whole[begin : begin + SOUND_RATE * 4]


def _with_pauses(kind: str) -> bytes:
    """Four seconds of pictures, with sound from 1 to 2 and from 3 to 4."""
    buffer = BytesIO()
    with av.open(buffer, "w", format=kind) as file:
        stream = file.add_stream("libx264", rate=10)
        stream.width, stream.height, stream.pix_fmt = 320, 240, "yuv420p"
        voice = file.add_stream("aac", rate=SOUND_RATE, layout="stereo")
        packets = []
        for number in range(40):
            pixels = np.zeros((240, 320, 3), np.uint8)
            packets += stream.encode(av.VideoFrame.from_ndarray(pixels, "rgb24"))
        packets += stream.encode()
        samples = _tone(440, 1).to_ndarray()
        for start in (1, 3):
            for begin in range(0, SOUND_RATE, 960):
                part = np.ascontiguousarray(samples[:, 2 * begin : 2 * (begin + 960)])
                frame = av.AudioFrame.from_ndarray(part, "s16", "stereo")
                frame.sample_rate, frame.time_base = SOUND_RATE, Fraction(1, SOUND_RATE)
                frame.pts = start * SOUND_RATE + begin
                packets += voice.encode(frame)
        packets += voice.encode()
        for packet in sorted(packets, key=lambda p: p.dts * p.time_base):
            file.mux(packet)
    return buffer.getvalue()


@pytest.mark.parametrize("kind", ["mp4", "matroska", "mpegts"])
def test_the_sound_fits_the_pictures(tmp_path: Path, kind: str):
    path = tmp_path / "clip"
    path.write_bytes(_with_pauses(kind))

    def loud(start: float) -> list[bool]:
        """For each tenth of a second."""
        request = {"operation": "sound", "start": start, "seconds": 4 - start}
        data = b"".join(data for _, data in pool.stream("sounds", path, request))
        sound = np.abs(np.frombuffer(data, "<i2").reshape(-1, 2)[:, 0].astype(int))
        return [bool(part.max() > 4000) for part in np.array_split(sound, 40)]

    heard = np.array(loud(0))
    assert not heard[1:9].any() and heard[11:19].all()
    assert not heard[21:29].any() and heard[31:39].all()


def _damaged(song: bytes) -> bytes:
    middle = len(song) // 2
    return song[:middle] + bytes(600) + song[middle + 600 :] + b"\x01\xff" * 2000


@pytest.mark.asyncio
async def test_a_damaged_part_of_the_music(client, add_photo):  # noqa: F811
    content = _damaged(_song(seconds=4, kind="mp3", codec="libmp3lame"))
    song = await _upload(client, content, "song.mp3")
    photo = await add_photo(_jpeg())
    music = {"sound_id": song["id"], "volume": 1}
    draft = _film([_photo(photo.id, **PLACE)], music=music, seconds=4)
    _, film = await _export(client, draft, "MP4")
    sound = _heard(film)
    # Before the damaged part, and after it.
    assert min(_strength(sound, 440, 0.5), _strength(sound, 440, 2.3)) > 0.05


@pytest.fixture
def prepare(client, add_photo, monkeypatch, TestSessionLocal):  # noqa: F811
    """An export of a film with one long page, without running it."""
    monkeypatch.setattr(export_jobs, "SessionLocal", TestSessionLocal)

    async def _prepare() -> UUID:
        video = await _video(add_photo, TestSessionLocal, _clip())
        made = await _create(client, _film([_photo(video.id, **PLACE)], seconds=60))
        async with TestSessionLocal() as db:
            creation = await db.get(models.Creation, UUID(made["id"]))
            job = await creations.new_export(db, creation, "MP4")
            db.add(job)
            await db.commit()
            return job.id

    return _prepare


async def _job(TestSessionLocal, job_id: UUID) -> models.ExportJob:
    async with TestSessionLocal() as db:
        return await db.get(models.ExportJob, job_id)


@pytest.mark.asyncio
async def test_a_film_stops_in_the_middle_of_a_page(prepare, TestSessionLocal):
    job_id = await prepare()
    running = asyncio.create_task(export_jobs.process_export_job(job_id))
    async with asyncio.timeout(60):
        while (await _job(TestSessionLocal, job_id)).progress <= 25:
            await asyncio.sleep(0.02)
    async with TestSessionLocal() as db:
        (await db.get(models.ExportJob, job_id)).status = "cancelled"
        await db.commit()
    await asyncio.wait_for(running, 60)
    job = await _job(TestSessionLocal, job_id)
    assert job.status == models.ExportJobStatus.CANCELLED and job.progress < 99
    assert not (Path(get_settings().fs_exports_dir) / job_id.hex).exists()
    # The process that read the video is no longer taken.
    places = pool._pool._places[("clips", False)]
    assert places._value == places._initial_value


@pytest.mark.asyncio
async def test_a_film_goes_on_after_a_restart(prepare, monkeypatch, TestSessionLocal):
    """The server ends while the thread still works on the film."""
    begun, may_end = threading.Event(), threading.Event()

    def slow(*_):
        begun.set()
        may_end.wait(30)
        yield creation_film.Written(Path(), 0, 0.1)

    monkeypatch.setattr(creation_film, "write_film", slow)
    job_id = await prepare()
    running = asyncio.create_task(export_jobs.process_export_job(job_id))
    assert await asyncio.to_thread(begun.wait, 30)
    running.cancel()
    try:
        with pytest.raises(asyncio.CancelledError):
            await running
    finally:
        may_end.set()
    # `continue_unfinished` looks for this.
    job = await _job(TestSessionLocal, job_id)
    assert job.status == models.ExportJobStatus.RUNNING
