"""Prepare a fresh checkout or worktree for tests, in seconds. See Development setup.

Every worktree gets its own `.venv` and `node_modules`. Their files come from the caches
of uv and pnpm. The native module is built once for each state of `native/`.
"""

import argparse
import hashlib
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "arciva-dev"
VENV = ROOT / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")

#: Unlike a release: a little slower to run, but built on all cores.
FAST_BUILD = {
    "CARGO_PROFILE_RELEASE_LTO": "off",
    "CARGO_PROFILE_RELEASE_CODEGEN_UNITS": "16",
}


def run(*command: str, env: dict[str, str] | None = None) -> None:
    started = time.monotonic()
    # Without `VIRTUAL_ENV`, uv cannot change the environment of another checkout.
    values = {k: v for k, v in os.environ.items() if k != "VIRTUAL_ENV"}
    subprocess.run(command, cwd=ROOT, env=values | (env or {}), check=True)
    print(f"{time.monotonic() - started:.1f}s {' '.join(command[:4])}", flush=True)


def output(*command: str) -> str:
    return subprocess.check_output(command, cwd=ROOT, text=True).strip()


def native_wheel() -> Path:
    """The module of exactly these sources, from the cache if they are committed."""
    changed = output("git", "status", "--porcelain", "--", "native")
    system = f"{platform.system()}-{platform.machine()}".lower()
    rust = output("rustc", "-V").split()[1]
    folder = (
        CACHE
        / "wheels"
        / system
        / f"{rust}-{output('git', 'rev-parse', 'HEAD:native')}"
    )
    if not changed and (wheels := list(folder.glob("*.whl"))):
        return wheels[0]
    CACHE.mkdir(parents=True, exist_ok=True)
    building = Path(tempfile.mkdtemp(prefix="building-", dir=CACHE))
    # The worktrees share the compiled packages. Cargo lets one build wait for another.
    target = os.environ.get("CARGO_TARGET_DIR") or str(CACHE / "target")
    run(
        *("uv", "build", "--quiet", "--wheel", "--out-dir", str(building), "native"),
        env={"CARGO_TARGET_DIR": target, **FAST_BUILD},
    )
    if not changed:
        folder.parent.mkdir(parents=True, exist_ok=True)
        try:
            # At once, so that nobody finds half a wheel.
            building.rename(folder)
            building = folder
        except OSError:
            # Another worktree was faster, and has built the same.
            if not list(folder.glob("*.whl")):
                raise
            shutil.rmtree(building)
            building = folder
    return next(building.glob("*.whl"))


def python_packages() -> None:
    if PYTHON.exists():
        version = output(str(PYTHON), "-c", "import sys; print(sys.version_info[:2])")
        if version != "(3, 12)":
            # Something may still run with it.
            sys.exit(f"{VENV} has Python {version}. Remove it if nothing uses it.")
    else:
        run("uv", "venv", "--quiet", "--python", "3.12", str(VENV))
    install = ("uv", "pip", "install", "--quiet", "--python", str(PYTHON))
    files = ("requirements.txt", "requirements-tests.txt")
    run(*install, "--require-hashes", *(f"-rbackend/{name}" for name in files))
    run(*install, "black==24.3.0", "flake8")
    wheel = native_wheel()
    # The version stays the same while the sources change.
    run(*install, "--reinstall", "--no-deps", str(wheel))
    if wheel.parent.name.startswith("building-"):
        shutil.rmtree(wheel.parent)


def exiftool() -> None:
    """The version of the image, which the tests find by themselves."""
    script = ROOT / "packaging" / "fetch_tools.py"
    place = ROOT / "packaging" / "tools" / "exiftool"
    # The script names the version.
    version = hashlib.sha256(script.read_bytes()).hexdigest()[:16]
    kept = CACHE / "exiftool" / f"{sys.platform}-{version}"
    if not kept.exists():
        run(str(PYTHON), str(script), "exiftool")
        kept.parent.mkdir(parents=True, exist_ok=True)
        copy = Path(tempfile.mkdtemp(prefix="building-", dir=CACHE))
        shutil.copytree(place, copy, dirs_exist_ok=True)
        try:
            copy.rename(kept)
        except OSError:
            # Another worktree was faster.
            shutil.rmtree(copy)
    else:
        shutil.copytree(kept, place, dirs_exist_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "part", nargs="?", choices=["all", "backend", "frontend"], default="all"
    )
    part = parser.parse_args().part
    needed = {"backend": ["uv", "rustc"], "frontend": ["pnpm"]}
    parts = list(needed) if part == "all" else [part]
    if missing := [t for p in parts for t in needed[p] if not shutil.which(t)]:
        parser.error(f"Install first: {', '.join(missing)}")
    if "backend" in parts:
        python_packages()
        exiftool()
        print(f"Python for tests and tools: {PYTHON}")
    if "frontend" in parts:
        run(
            *("pnpm", "install", "--frozen-lockfile", "--prefer-offline"),
            *("--filter", "./frontend"),
        )
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
