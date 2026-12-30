"""Render admission on machines with and without memory pressure signals."""

import asyncio
import threading
from pathlib import Path

import pytest

from backend.app import resources
from backend.app.services import render_slots


def test_the_two_processes_together_get_the_local_render_budget() -> None:
    for memory in (0, 4 * 1024**3, 24 * 1024**3):
        local = resources.render_budget(memory, separate_worker=False)
        shared = resources.render_budget(memory, separate_worker=True)
        assert 0 < 2 * shared == local == (memory or 2 * 1024**3) // 2


@pytest.fixture
def linux(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    proc, group = tmp_path / "proc", tmp_path / "group"
    (proc / "self").mkdir(parents=True)
    (proc / "pressure").mkdir()
    group.mkdir()
    monkeypatch.setattr(resources, "platform", "linux")
    monkeypatch.setattr(resources, "_PROC", proc)
    monkeypatch.setattr(resources, "_CONTROL_GROUP", group)
    monkeypatch.setattr(resources, "_physical_memory", lambda: 1024**3)
    return tmp_path


def test_windows_uses_available_physical_memory(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(resources, "platform", "win32")
    monkeypatch.setattr(resources, "_windows_memory", lambda: (1024**3, 1024**2))
    assert resources._sample() == resources.MemorySample(None, 1024**2, True)
    monkeypatch.setattr(resources, "_windows_memory", lambda: (0, None))
    assert resources._sample() == resources.MemorySample()


def test_container_and_host_pressure(linux: Path) -> None:
    proc, group = linux / "proc", linux / "group"
    (proc / "self/cgroup").write_text("0::/server/worker\n")
    (proc / "self/status").write_text("Name: python\nVmRSS: 512 kB\n")
    (proc / "meminfo").write_text("MemTotal: 1048576 kB\nMemAvailable: 524288 kB\n")
    server = group / "server"
    worker = server / "worker"
    worker.mkdir(parents=True)
    (server / "memory.max").write_text("10000000")
    (server / "memory.high").write_text("8000000")
    (server / "memory.current").write_text("7900000")
    (worker / "memory.max").write_text("9000000")
    (worker / "memory.high").write_text("max")
    (worker / "memory.current").write_text("1000000")
    assert resources.memory_bytes() == 8000000
    assert resources._sample() == resources.MemorySample(512 * 1024, 100000, True)
    (server / "memory.stat").write_text("inactive_file 1000000\n")
    assert not resources._sample().pressure
    for psi in (proc / "pressure/memory", worker / "memory.pressure"):
        psi.write_text("some avg10=1.01 avg60=0.15 avg300=0.00 total=4110\n")
        assert resources._sample().pressure
        psi.write_text("some avg10=0.00 avg60=1.15 avg300=0.00 total=4110\n")
        assert not resources._sample().pressure
    (proc / "meminfo").write_text("MemTotal: 1048576 kB\nMemAvailable: 0 kB\n")
    assert resources._sample().pressure


def test_unavailable_signals_leave_fixed_limits(linux: Path) -> None:
    group = linux / "group"
    (group / "memory.max").write_text("max")
    (group / "memory.current").write_text("unknown")
    (group / "memory.pressure").write_text("some avg10=missing")
    (group / "memory.events").write_text("high error")
    assert resources.memory_bytes() == 1024**3
    assert resources.MemoryMonitor().read(4) == (resources.MemorySample(), 4)


def test_only_new_events_reduce_capacity(
    linux: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (linux / "group/memory.current").write_text("0")
    events = linux / "group/memory.events"
    events.write_text("high 100\nmax 1\noom 0\n")
    now = 0.0
    monkeypatch.setattr(resources, "monotonic", lambda: now)
    monitor = resources.MemoryMonitor()
    monkeypatch.setattr(render_slots, "_monitor", monitor)
    limit = render_slots.FairLimit(4, budget=4 * 1024**3, monitor=monitor)
    assert limit.spare(1024)
    events.write_text("high 101\nmax 1\noom 0\n")
    now = 0.9
    assert not render_slots.has_pressure()
    now = 1.0
    assert render_slots.has_pressure() and not limit.spare(1024)
    for now, expected in ((5.9, 1), (6.0, 2), (11.0, 3), (16.0, 4)):
        assert limit.snapshot()["places"] == expected
        assert limit.spare(1024) == (expected == 4)


@pytest.mark.asyncio
async def test_pressure_drains_running_work_and_keeps_fairness(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    now = 0.0
    monkeypatch.setattr(resources, "monotonic", lambda: now)
    monkeypatch.setattr(render_slots, "monotonic", lambda: now)
    monkeypatch.setattr(
        resources, "_sample", lambda: resources.MemorySample(4321, 200, now > 0)
    )
    limit = render_slots.FairLimit(3, budget=100, monitor=resources.MemoryMonitor())
    order: list[int] = []

    async def photo(index: int) -> None:
        await limit.run(lambda: order.append(index), size=1, visible=index > 0)

    with limit.reserve(20):
        with limit.reserve(30):
            now = 2.0
            tasks = [asyncio.create_task(photo(n)) for n in range(6)]
            await asyncio.sleep(0)
            state = limit.snapshot()
            assert state["places"] == 1 and state["running"] == 2
            assert state["waiting"] == 6 and state["estimated_bytes"] == 50
            assert state["resident_bytes"] == 4321 and state["available_bytes"] == 200
        assert limit.snapshot()["waiting"] == 6
        now = 3.0
    await asyncio.gather(*tasks)
    assert order == [1, 2, 3, 0, 4, 5]
    assert limit.snapshot()["wait_seconds"] == 6.0


@pytest.mark.asyncio
async def test_cancelled_native_call_holds_its_bytes_until_return(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        resources, "_sample", lambda: resources.MemorySample(pressure=True)
    )
    limit = render_slots.FairLimit(3, budget=100, monitor=resources.MemoryMonitor())
    started, release = asyncio.Event(), threading.Event()
    loop = asyncio.get_running_loop()

    def hold() -> None:
        loop.call_soon_threadsafe(started.set)
        release.wait()

    task = asyncio.create_task(limit.run(hold, size=120))
    try:
        await started.wait()
        waiting = asyncio.create_task(limit.run(lambda: pytest.fail("ran"), size=1))
        await asyncio.sleep(0)
        for pending in (waiting, task):
            pending.cancel()
            with pytest.raises(asyncio.CancelledError):
                await pending
        state = limit.snapshot()
        assert state["cancelled"] == 2 and state["waiting"] == 0
        assert state["running"] == 1 and state["estimated_bytes"] == 120
        assert state["reserved_bytes"] == 100
    finally:
        release.set()
    await limit.run(lambda: None, size=20)
    state = limit.snapshot()
    assert state["started"] == 2 and state["peak_estimated_bytes"] == 120
    assert state["running"] == state["estimated_bytes"] == state["reserved_bytes"] == 0
