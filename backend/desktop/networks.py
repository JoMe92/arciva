"""In which network this computer is, so that it opens only where it should."""

from __future__ import annotations

import hashlib
import ipaddress
import re
import socket
import struct
import subprocess
import sys
from pathlib import Path

#: The addresses of Tailscale, and its own server, which exists in each tailnet.
_TAILNET = ipaddress.ip_network("100.64.0.0/10")
_TAILSCALE_SERVER = "100.100.100.100"
_MAC = re.compile(r"(?:[0-9a-f]{1,2}[:-]){5}[0-9a-f]{1,2}", re.IGNORECASE)
_NO_CONSOLE = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def _address_towards(target: str) -> str | None:
    """Our address in the network that leads there. Sends nothing."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect((target, 80))
            return sock.getsockname()[0]
    except OSError:
        return None


def tailscale_address() -> str | None:
    address = _address_towards(_TAILSCALE_SERVER)
    if address is None or ipaddress.ip_address(address) not in _TAILNET:
        return None
    # Some providers and hotels give out the same addresses, but encrypt nothing.
    return address if _belongs_to_tailscale(address) else None


def _belongs_to_tailscale(address: str) -> bool:
    if sys.platform == "linux":
        return _address_of_interface("tailscale0") == address
    if sys.platform == "win32":
        return "tailscale" in _adapter_of(address, _output("ipconfig")).lower()
    # Those of programs for private networks, unlike `en0` for Wi-Fi and cables.
    return _adapter_of(address, _output("ifconfig")).startswith("utun")


def _address_of_interface(name: str) -> str | None:
    """Only on Linux."""
    import fcntl

    get_address = 0x8915
    request = struct.pack("256s", name.encode("ascii"))
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            answer = fcntl.ioctl(sock.fileno(), get_address, request)
    except OSError:
        return None
    return socket.inet_ntoa(answer[20:24])


def _adapter_of(address: str, listing: str) -> str:
    """The headline above an address in the list of `ipconfig` or `ifconfig`."""
    headline = ""
    for line in listing.splitlines():
        if line and not line[0].isspace():
            headline = line
        elif address in re.split(r"[\s:()]+", line):
            return headline
    return ""


def home_address() -> str | None:
    """The address in the network at home, not one that the whole internet reaches."""
    address = _address_towards("8.8.8.8")
    if address is None:
        return None
    ip = ipaddress.ip_address(address)
    if ip.is_loopback or ip in _TAILNET or not ip.is_private:
        return None
    return address


def _output(*command: str) -> str:
    try:
        return subprocess.run(
            command,
            capture_output=True,
            timeout=5,
            check=False,
            creationflags=_NO_CONSOLE,
        ).stdout.decode("utf-8", errors="replace")
    except (OSError, subprocess.SubprocessError):
        return ""


def _router() -> str | None:
    """The address of the router."""
    if sys.platform == "linux":
        try:
            routes = Path("/proc/net/route").read_text().splitlines()[1:]
        except OSError:
            return None
        for route in routes:
            fields = route.split()
            if fields[1] == "00000000" and fields[2] != "00000000":
                return socket.inet_ntoa(bytes.fromhex(fields[2])[::-1])
        return None
    if sys.platform == "win32":
        # Destination, mask, router. The words around them depend on the language.
        found = re.search(
            r"^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)",
            _output("route", "print", "-4", "0.0.0.0"),
            re.MULTILINE,
        )
    else:
        found = re.search(
            r"gateway:\s*(\d+\.\d+\.\d+\.\d+)", _output("route", "-n", "get", "default")
        )
    return found[1] if found else None


def _hardware_address(ip: str) -> str | None:
    if sys.platform == "linux":
        try:
            table = Path("/proc/net/arp").read_text()
        except OSError:
            return None
    else:
        table = _output("arp", "-a" if sys.platform == "win32" else "-an")
    for line in table.splitlines():
        if ip in re.split(r"[\s()]+", line) and (found := _MAC.search(line)):
            parts = re.split(r"[:-]", found[0].lower())
            address = ":".join(part.zfill(2) for part in parts)
            return None if address == "00:00:00:00:00:00" else address
    return None


def home_network() -> str | None:
    """Tells networks apart by their router, or None if that is not possible.

    The numbers alone say little: most networks are called 192.168.1.0.
    """
    router = _router()
    hardware = _hardware_address(router) if router else None
    if hardware is None:
        return None
    return hashlib.sha256(f"{router} {hardware}".encode()).hexdigest()[:32]
