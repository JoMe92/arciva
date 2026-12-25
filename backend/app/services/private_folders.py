"""Which folders with photos other people of the same Windows computer can open.

`_keep_from_others` in `deps.py` does this for Linux and macOS. On Windows, a folder gets
the rights of the one above it, and other drives often let every account in. New folders
of the desktop application are closed from the start, see `backend/desktop/environment.py`.
Those that are there already may be shared on purpose, so the owner only gets to know.
"""

from __future__ import annotations

import ctypes
import logging
import re
import sys
from pathlib import Path

from ..deps import get_settings

logger = logging.getLogger("arciva.folders")

#: Groups to which other people belong, as short names and as numbers: everyone, users,
#: guests, those who are logged in, at the computer or over the network, and the domain.
_OTHERS = {
    *("WD", "BU", "BG", "AU", "IU", "NU", "AN", "DU", "DG"),
    *("S-1-1-0", "S-1-5-2", "S-1-5-4", "S-1-5-7", "S-1-5-11"),
    *("S-1-5-32-545", "S-1-5-32-546"),
}
#: Rights as letters that include reading: all, or those for reading files.
_READING = {"GA", "GR", "FA", "FR", "CC"}
_ALLOWS = {"A", "XA", "OA"}


def _lets_others_read(rules: str) -> bool:
    """Whether the rules of a folder, in the notation SDDL, let such a group read it."""
    if not rules.startswith("D:") or "NO_ACCESS_CONTROL" in rules:
        # Without a list, everybody can do everything.
        return True
    for rule in re.findall(r"\(([^()]*)", rules):
        # Kind, flags, rights, two for other things than files, and who it is about.
        parts = rule.split(";")
        if len(parts) < 6:
            # The brackets of a condition inside of a rule.
            continue
        kind, rights, who = parts[0], parts[2], parts[5]
        if kind not in _ALLOWS or who not in _OTHERS:
            continue
        if rights.lower().startswith("0x"):
            number = int(rights, 16)
            # The list of files, or one of the rights for everything and for reading.
            if number & 0x1 or number & 0x90000000:
                return True
        elif _READING & set(re.findall("..", rights)):
            return True
    return False


def _rules_of(folder: Path) -> str:
    """The rules of a folder on Windows. Raises ``OSError``."""
    from ctypes import wintypes

    security = ctypes.WinDLL("advapi32", use_last_error=True)  # type: ignore
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)  # type: ignore
    pointer = ctypes.c_void_p
    security.GetNamedSecurityInfoW.argtypes = [
        wintypes.LPCWSTR,
        ctypes.c_int,
        wintypes.DWORD,
        *[pointer] * 5,
    ]
    security.GetNamedSecurityInfoW.restype = wintypes.DWORD
    convert = security.ConvertSecurityDescriptorToStringSecurityDescriptorW
    convert.argtypes = [pointer, wintypes.DWORD, wintypes.DWORD, pointer, pointer]
    convert.restype = wintypes.BOOL
    kernel.LocalFree.argtypes = [pointer]
    kernel.LocalFree.restype = pointer

    a_file, its_rules, version = 1, 4, 1
    found, text = pointer(), pointer()
    problem = security.GetNamedSecurityInfoW(
        str(folder), a_file, its_rules, None, None, None, None, ctypes.byref(found)
    )
    if problem:
        raise OSError(f"error {problem}")
    try:
        if not convert(found, version, its_rules, ctypes.byref(text), None):
            raise OSError(f"error {ctypes.get_last_error()}")  # type: ignore
        return ctypes.wstring_at(text.value or 0)
    finally:
        kernel.LocalFree(text)
        kernel.LocalFree(found)


def open_folders() -> list[str]:
    """Folders with photos or the database that other people can open."""
    if sys.platform != "win32":
        return []
    settings = get_settings()
    media = Path(settings.fs_root)
    folders = {media, Path(settings.fs_originals_dir)}
    if settings.database_url.startswith("sqlite"):
        folders.add(Path(settings.app_db_path).parent)
    found = []
    for folder in sorted(folders):
        # What is inside of the media folder has its rules.
        if folder != media and media in folder.parents:
            continue
        try:
            if _lets_others_read(_rules_of(folder)):
                found.append(str(folder))
        except OSError as exc:
            logger.warning("the rights of a folder cannot be read: %s", exc)
    return found
