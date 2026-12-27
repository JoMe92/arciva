"""Bring back the last backup, on this computer or on another one that takes over.

Usage: python -m backend.tools.restore_backup [--list] [--from FOLDER] [--replace]

Stop Arciva on this computer first. If another server used the same drive with the
originals until now, it notices the change and accepts nothing any more.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

from backend.app.db import engine
from backend.app.deps import get_settings
from backend.app.services import backups, identity, jobs
from backend.app.services.backup_restore import Compared, RestoreError, restore
from backend.app.storage import PosixStorage


def _usual_place() -> Path:
    """Where backups are. A new server does not know yet that the drive is its own."""
    storage = PosixStorage.from_env()
    if chosen := get_settings().backup_dir.strip():
        return Path(chosen).expanduser()
    if storage.originals_chosen:
        return storage.originals / backups.FOLDER
    return storage.root / "backups"


def _choose(folder: Path) -> list[backups.Backup]:
    """Either one backup, or all in a folder."""
    one = backups.read(folder)
    return [one] if one else backups.found_in(folder)


def _tell_about_drive(result: Compared | None) -> None:
    if result is None:
        print("The originals were not found. Connect their drive, and run this again.")
        return
    if result.added:
        print(f"{result.added} photos are newer than the backup. They are imported.")
    for email, count in result.in_doubt.items():
        print(
            f"{email}: nobody can tell whether {count} new photos are from a phone. "
            "The AI does not look at them until this account says it, in the library "
            "under Filters, Sort out phone photos, Unknown origin."
        )
    if result.found_again:
        print(f"{result.found_again} photos were in another folder.")
    if result.unknown:
        print(f"{result.unknown} files on the drive were left alone.")
    if result.missing:
        names = ", ".join(result.missing[:10])
        more = " and others" if len(result.missing) > 10 else ""
        print(f"{len(result.missing)} originals are missing: {names}{more}")


async def bring_back(options: argparse.Namespace) -> int:
    folder = options.source or _usual_place()
    found = _choose(folder)
    if not found:
        print(f"There is no backup in {folder}.", file=sys.stderr)
        return 1
    if options.list:
        for backup in found:
            print(
                f"{backup.folder.name}  version {backup.version}  "
                f"{backup.rows.get('assets', 0)} photos  {backup.size / 1e6:.0f} MB"
            )
        return 0
    if get_settings().redis_url and await jobs.worker_is_running():
        print(
            "Arciva is running. Stop it, wait 20 seconds and run this again.",
            file=sys.stderr,
        )
        return 1
    try:
        result = await restore(found[0], engine, replace=options.replace)
    except (RestoreError, OSError) as exc:
        print(exc, file=sys.stderr)
        return 1
    _tell_about_drive(result)
    if identity.public_key(get_settings().secret_key) != found[0].server:
        print(
            "SECRET_KEY is another one than before. Everybody has to log in again, "
            "helpers have to be connected again, and links of galleries are not shown "
            "any more. Accounts with a second factor cannot log in: remove it with "
            "backend.tools.set_password --remove-second-factor."
        )
    print("Done. You can start Arciva. It makes the previews again meanwhile.")
    return 0


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--list", action="store_true", help="only show the backups")
    parser.add_argument(
        "--from",
        dest="source",
        type=Path,
        help="the folder of a backup, or the one that has them",
    )
    parser.add_argument(
        "--replace",
        action="store_true",
        help="replace the accounts and photos that this Arciva has",
    )
    return asyncio.run(bring_back(parser.parse_args(arguments)))


if __name__ == "__main__":
    sys.exit(main())
