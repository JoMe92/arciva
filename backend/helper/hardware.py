"""The address of the network card, with which the server can wake this computer."""

from __future__ import annotations

import ctypes
import re
import socket
import struct
import sys
import uuid
from pathlib import Path
from urllib.parse import urlsplit

_NOTHING = "00:00:00:00:00:00"


def _own_ip(server: str) -> str:
    """Of the card that leads to the server, as a computer often has several."""
    parts = urlsplit(server)
    port = parts.port or (443 if parts.scheme == "https" else 80)
    family = socket.AF_INET
    target = socket.getaddrinfo(parts.hostname, port, family, socket.SOCK_DGRAM)[0][4]
    with socket.socket(family, socket.SOCK_DGRAM) as probe:
        # Sends nothing, only chooses the way.
        probe.connect(target)
        return probe.getsockname()[0]


def _on_linux(ip: str) -> str | None:
    import fcntl

    ask_address = 0x8915
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        for _, name in socket.if_nameindex():
            request = struct.pack("256s", name.encode()[:15])
            try:
                answer = fcntl.ioctl(probe.fileno(), ask_address, request)
            except OSError:
                continue
            if socket.inet_ntoa(answer[20:24]) == ip:
                return Path(f"/sys/class/net/{name}/address").read_text().strip()
    return None


def _on_windows(ip: str) -> str | None:
    # Asked for an address of its own, Windows answers from its memory.
    found = ctypes.create_string_buffer(6)
    length = ctypes.c_ulong(6)
    target = struct.unpack("<L", socket.inet_aton(ip))[0]
    failed = ctypes.windll.iphlpapi.SendARP(  # type: ignore[attr-defined]
        ctypes.c_ulong(target), 0, found, ctypes.byref(length)
    )
    return None if failed or length.value != 6 else found.raw.hex(":")


def _elsewhere() -> str | None:
    number = uuid.getnode()
    # With this bit, Python has made it up.
    return None if number >> 40 & 1 else number.to_bytes(6, "big").hex(":")


def hardware_address(server: str) -> str | None:
    """None if it is not known, for example with a VPN, which has no card."""
    try:
        ip = _own_ip(server)
        if ip.startswith("127."):
            # On this computer, without any card.
            return None
        if sys.platform == "linux":
            found = _on_linux(ip)
        elif sys.platform == "win32":
            found = _on_windows(ip)
        else:
            found = _elsewhere()
    except (OSError, ValueError, IndexError):
        return None
    if not found or found == _NOTHING or not re.fullmatch(r"(\w\w:){5}\w\w", found):
        return None
    return found.lower()
