"""Plan and run focused checks from the repository root. See Contributing."""

import argparse
from contextlib import ExitStack
import errno
import os
from pathlib import Path
import shlex
import subprocess
import sys
import time

DESIGN = "src/design-system/__tests__/"
RULES = {DESIGN + "rules.test.ts", DESIGN + "ruleNumbers.test.ts"}
BACKEND = "backend/tests/"
TEXTS = BACKEND + "test_translations.py"
CONTROLS = "TestControls"
TRANSLATIONS = "TestTranslations"
PNPM = ["pnpm", "--filter", "./frontend"]


def python() -> str:
    """The active environment, or else the one of this checkout."""
    if sys.prefix != sys.base_prefix or "CONDA_PREFIX" in os.environ:
        return sys.executable
    own = Path(__file__).resolve().parents[1] / ".venv"
    candidates = [own / "bin" / "python", own / "Scripts" / "python.exe"]
    return next((str(p) for p in candidates if p.exists()), sys.executable)


def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], text=True)


def changed_files(start: str, end: str | None = None) -> tuple[set[str], set[str]]:
    """Changed paths and those edited in place. Keep both names of a rename."""
    revisions = [start, end] if end else [start]
    diff = git("diff", "--no-renames", "--name-status", "-z", *revisions)
    fields = diff.split("\0")[:-1]
    changes = dict(zip(fields[1::2], fields[::2], strict=True))
    paths = set(changes)
    if not end:
        paths.update(
            git("ls-files", "--others", "--exclude-standard", "-z").split("\0")[:-1]
        )
    return paths, {path for path, status in changes.items() if status == "M"}


def external_tests(paths: set[str], modified: set[str]) -> set[str]:
    """Vitest also reads a few files outside frontend/."""
    tests: set[str] = set()
    for path in paths:
        if path == "docs/user-guide/shortcuts.md":
            tests.add("src/shared/__tests__/shortcuts.test.ts")
        if path.startswith("docs/design-system/"):
            tests.update(RULES | {DESIGN + "designSystem.test.ts"})
        # Both rules only check that a test named in the guide exists.
        if (
            path not in modified
            and Path(path).parent == Path(BACKEND)
            and path.endswith(".py")
        ):
            tests.update(RULES)
        if path.startswith("backend/tests/fixtures/") and path.endswith(".json"):
            tests.update(
                {
                    "src/shared/api/__tests__/newEdits.test.ts",
                    "src/shared/library/__tests__/",
                }
            )
        if path.startswith("backend/app/knowledge/") and path.endswith(".json"):
            tests.update(
                {
                    "src/features/workspace/film/__tests__/filmsOfAssistant.test.ts",
                    "src/features/workspace/layers/__tests__/"
                    "templatesOfAssistant.test.ts",
                }
            )
        if path.endswith("/LibraryDatabase.kt"):
            tests.add("src/shared/library/__tests__/")
    return tests


def frontend_pr(paths: set[str], modified: set[str]) -> str:
    # Never pass filenames from a pull request to the shell.
    if not all(p.startswith(("backend/", "docs/", "openspec/")) for p in paths):
        return "full"
    tests = external_tests(paths, modified)
    if tests:
        return " ".join(sorted(tests))
    if any(Path(p).parent == Path(BACKEND) and p.endswith(".py") for p in modified):
        return "none"
    return "full"


def backend_test(path: str) -> bool:
    return path.startswith(BACKEND + "test_") and path.endswith(".py")


def frontend_test(path: str) -> bool:
    return path.startswith("frontend/src/") and path.endswith((".test.ts", ".test.tsx"))


def plan(paths: set[str], modified: set[str], selected: set[str]) -> list[list[str]]:
    """Keep source deletions in the scope, but never lint or run a missing file."""
    existing = {p for p in paths if Path(p).is_file()}
    tests = existing | selected
    backend = {p for p in tests if backend_test(p)}
    frontend = {p.removeprefix("frontend/") for p in tests if frontend_test(p)}
    commands: list[list[str]] = []
    sources = {p for p in paths if p.startswith("backend/") and p.endswith(".py")}
    scripts = {
        p
        for p in paths
        if p.startswith("frontend/src/") and p.endswith((".ts", ".tsx"))
    }
    if sources and not backend:
        raise ValueError("Add a relevant backend test file or run the full checks.")
    if scripts and not frontend:
        raise ValueError("Add a relevant frontend test file or run the full checks.")

    if files := sorted(sources & existing):
        commands.extend(
            [
                [python(), "-m", "black", "--check", *files],
                [python(), "-m", "flake8", "--config=backend/.flake8", *files],
            ]
        )
    if files := sorted(scripts & existing):
        commands.append(
            [*PNPM, "exec", "eslint", *(p.removeprefix("frontend/") for p in files)]
        )

    # The assistant reads labels from application sources, not from tests.
    texts = []
    if any("/__tests__/" not in p for p in scripts):
        texts.append(CONTROLS)
    if any(
        p.startswith(
            (
                "frontend/src/locales/",
                "mobile/android/app/src/main/kotlin/",
                "mobile/android/app/src/main/res/values",
                "mobile/ios/App/",
            )
        )
        or p in {"native/src/profiles.json", "backend/app/knowledge/film_profiles.json"}
        for p in paths
    ):
        texts.append(TRANSLATIONS)
    if backend == {TEXTS}:
        commands.append(
            [sys.executable, "-m", "unittest", "backend.tests.test_translations"]
        )
        backend.clear()
    elif texts and TEXTS not in backend:
        # Keep a mixed run in one pytest process. A frontend checkout needs only Python.
        if backend:
            backend.update(f"{TEXTS}::{case}" for case in texts)
        else:
            cases = [f"backend.tests.test_translations.{case}" for case in texts]
            commands.append([sys.executable, "-m", "unittest", *cases])
    if backend:
        commands.append([python(), "-m", "pytest", "-q", *sorted(backend)])
    frontend.update(external_tests(paths, modified))
    if frontend:
        commands.append([*PNPM, "test", "--run", "--maxWorkers=2", *sorted(frontend)])
    if any(
        p.startswith(("docs/", "website/", "frontend/public/icons/"))
        or p in {"frontend/src/index.css", "frontend/package.json"}
        for p in paths
    ):
        commands.append(["npm", "--prefix", "website", "test"])
    if paths & {"tools/check.py", "tools/test_check.py"}:
        commands.append([python(), "-m", "unittest", "tools.test_check"])
    return commands


def reserve(fd: int) -> bool:
    """One cooperating run across worktrees. Closing the file releases the lock."""
    try:
        if os.name == "nt":
            import msvcrt

            msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError as error:
        if error.errno in (errno.EAGAIN, errno.EACCES):
            return False
        raise
    return True


def run(commands: list[list[str]], *, preview: bool, if_idle: bool) -> int:
    with ExitStack() as stack:
        if if_idle and not preview:
            folder = Path(git("rev-parse", "--git-common-dir").strip())
            lock = stack.enter_context((folder / "arciva-check.lock").open("a+b"))
            lock.seek(0)
            if not reserve(lock.fileno()):
                print(
                    "Another shared check is running. No checks ran.", file=sys.stderr
                )
                return 75
        for command in commands:
            print("+", shlex.join(command), flush=True)
            if not preview:
                started = time.monotonic()
                result = subprocess.run(command)
                print(f"{time.monotonic() - started:.1f}s", flush=True)
                if result.returncode:
                    return result.returncode
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument(
        "--base", default="origin/develop", help="compare from merge base"
    )
    scope.add_argument(
        "--focus",
        action="store_true",
        help="run only the named test files while editing",
    )
    parser.add_argument(
        "--if-idle",
        action="store_true",
        help="exit 75 if another --if-idle run holds the slot",
    )
    parser.add_argument("--plan", action="store_true", help="only show commands")
    parser.add_argument("--frontend-pr", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("tests", nargs="*", help="additional test files from the root")
    args = parser.parse_args()
    os.chdir(Path(__file__).resolve().parents[1])
    if args.frontend_pr:
        sys.stdout.write(frontend_pr(*changed_files("HEAD^1", "HEAD")) + "\n")
        return 0
    selected = {Path(p).as_posix() for p in args.tests}
    for path in selected:
        if not (backend_test(path) or frontend_test(path)) or not Path(path).is_file():
            parser.error(f"Expected an existing test file, got {path}")
    if args.focus:
        if not selected:
            parser.error("--focus needs at least one test file.")
        commands = plan(set(), set(), selected)
        return run(commands, preview=args.plan, if_idle=args.if_idle)

    start = git("merge-base", args.base, "HEAD").strip()
    paths, modified = changed_files(start)
    try:
        commands = plan(paths, modified, selected)
    except ValueError as error:
        parser.error(str(error))
    if not commands:
        parser.error("No focused checks found. See docs/contributing/conventions.md.")
    if any(
        p.startswith(("native/", "mobile/", "packaging/", ".github/")) for p in paths
    ):
        print(
            "Check native, mobile, packaging and workflow changes separately.",
            flush=True,
        )
    commands.insert(0, ["git", "diff", "--check", start])
    return run(commands, preview=args.plan, if_idle=args.if_idle)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
