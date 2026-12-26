"""Sets up a gallery host in the account of the user at Fly.io.

The token of the user is only used while this runs. It is never stored or logged.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import re
import secrets
from typing import Any

import httpx

from ..db import SessionLocal
from ..deps import get_settings
from ..version import VERSION
from . import gallery_host
from .gallery_host import HostProblem

logger = logging.getLogger("arciva.gallery_host")

API = "https://api.machines.dev/v1"
REGION = "fra"
VOLUME_GB = 1
NAME = re.compile(r"[a-z][a-z0-9-]{1,28}[a-z0-9]")
#: The first start loads the image, and the name has to become known.
_WAIT_SECONDS = 240


class Progress:
    """What the settings show meanwhile. One setup at a time."""

    running = False
    step: str | None = None
    error: str | None = None
    _task: asyncio.Task | None = None


progress = Progress()
transport: httpx.AsyncBaseTransport | None = None


def start(token: str, name: str, organisation: str) -> None:
    if progress.running:
        raise HostProblem("The setup is running already.")
    if not NAME.fullmatch(name):
        raise HostProblem(
            "Use 3 to 30 small letters, digits and hyphens for the name, "
            "beginning with a letter."
        )
    progress.running, progress.error, progress.step = True, None, "app"
    # Kept, because Python may otherwise drop a running task.
    progress._task = asyncio.create_task(_run(token.strip(), name, organisation))


async def _run(token: str, name: str, organisation: str) -> None:
    try:
        await set_up(token, name, organisation)
    except HostProblem as exc:
        progress.error = str(exc)
    except Exception:
        logger.exception("fly.io: the setup has failed")
        progress.error = "The setup has failed. Please try again."
    finally:
        progress.running, progress.step = False, None


async def _call(client: httpx.AsyncClient, method: str, path: str, **options) -> Any:
    """None if it does not exist."""
    try:
        response = await client.request(method, f"{API}{path}", **options)
    except httpx.HTTPError as exc:
        raise HostProblem("Fly.io cannot be reached.") from exc
    if response.status_code == 404:
        return None
    if response.status_code in (401, 403):
        raise HostProblem("Fly.io does not accept this token.")
    if response.is_success:
        return response.json() if response.content else {}
    try:
        reason = str(response.json().get("error", ""))[:300]
    except (ValueError, AttributeError):
        reason = ""
    if "billing" in reason or "credit card" in reason or response.status_code == 402:
        raise HostProblem(
            "Fly.io asks for a way to pay. Add it at fly.io/dashboard, and try again."
        )
    raise HostProblem(f"Fly.io did not accept it: {reason or response.status_code}")


def image_name() -> str:
    wanted = get_settings().gallery_host_image
    return wanted or f"ghcr.io/jome92/arciva:gallery-host-{VERSION}"


async def _is_published(client: httpx.AsyncClient, image: str) -> bool:
    registry, _, name = image.partition("/")
    if registry != "ghcr.io":
        return True
    path, _, tag = name.rpartition(":")
    try:
        ticket = await client.get(
            "https://ghcr.io/token",
            params={"service": "ghcr.io", "scope": f"repository:{path}:pull"},
        )
        found = await client.head(
            f"https://ghcr.io/v2/{path}/manifests/{tag}",
            headers={
                "Authorization": f"Bearer {ticket.json().get('token', '')}",
                "Accept": "application/vnd.oci.image.index.v1+json",
            },
        )
        return found.status_code == 200
    except (httpx.HTTPError, ValueError):
        return False


def machine_config(image: str, volume: str, key_sha256: str) -> dict[str, Any]:
    """The same as in deploy/fly.gallery-host.toml."""
    return {
        "image": image,
        "env": {
            "GALLERY_ADDRESS_HEADER": "Fly-Client-IP",
            "GALLERY_GB_A_DAY": "2",
            "GALLERY_KEY_SHA256": key_sha256,
        },
        "guest": {"cpu_kind": "shared", "cpus": 1, "memory_mb": 256},
        "mounts": [{"volume": volume, "path": "/data"}],
        "restart": {"policy": "on-failure", "max_retries": 10},
        "services": [
            {
                "protocol": "tcp",
                "internal_port": 8000,
                # Sleeps while nobody looks, and starts with the next visitor.
                "autostop": "stop",
                "autostart": True,
                "min_machines_running": 0,
                "ports": [
                    {"port": 80, "handlers": ["http"], "force_https": True},
                    {"port": 443, "handlers": ["tls", "http"]},
                ],
                "concurrency": {
                    "type": "requests",
                    "soft_limit": 60,
                    "hard_limit": 90,
                },
                "checks": [
                    {
                        "type": "http",
                        "method": "GET",
                        "path": "/health",
                        "interval": "30s",
                        "timeout": "5s",
                        "grace_period": "20s",
                    }
                ],
            }
        ],
    }


async def set_up(token: str, name: str, organisation: str) -> None:
    """Can be repeated: it goes on with what is there."""
    key = secrets.token_urlsafe(32)
    key_sha256 = hashlib.sha256(key.encode()).hexdigest()
    # Tokens of flyctl bring their own word in front.
    scheme = "" if token.startswith("FlyV1 ") else "Bearer "
    async with httpx.AsyncClient(timeout=60, transport=transport) as client:
        fly = httpx.AsyncClient(
            timeout=90,
            transport=transport,
            headers={"Authorization": f"{scheme}{token}"},
        )
        async with fly:
            image = image_name()
            published = await _is_published(client, image)
            await _prepare(fly, name, organisation, image, published, key_sha256)
    progress.step = "start"
    await _connect(f"https://{name}.fly.dev", key)


async def _prepare(
    fly: httpx.AsyncClient,
    name: str,
    organisation: str,
    image: str,
    published: bool,
    key_sha256: str,
) -> None:
    try:
        app = await _call(fly, "GET", f"/apps/{name}")
    except HostProblem:
        # Fly.io says the same for a wrong token and for the application of others.
        raise HostProblem(
            "Fly.io does not accept this token, or the name is taken. "
            "Try another name or a new token."
        ) from None
    machines = (
        await _call(fly, "GET", f"/apps/{name}/machines") if app is not None else []
    )
    machine = machines[0] if machines else None
    if machine and "GALLERY_ADDRESS_HEADER" not in machine["config"].get("env", {}):
        raise HostProblem("There is another application with this name.")
    if not published and not machine:
        raise HostProblem(
            "The gallery host of this version of Arciva is not published yet."
        )
    if app is None:
        await _call(
            fly, "POST", "/apps", json={"app_name": name, "org_slug": organisation}
        )
    known = await _call(fly, "GET", f"/apps/{name}/ip_assignments") or {}
    if not known.get("ips"):
        for kind in ("shared_v4", "v6"):
            await _call(
                fly, "POST", f"/apps/{name}/ip_assignments", json={"type": kind}
            )

    progress.step = "volume"
    volumes = await _call(fly, "GET", f"/apps/{name}/volumes") or []
    volumes = [volume for volume in volumes if volume["state"] == "created"]
    if machine:
        mounted = [mount["volume"] for mount in machine["config"].get("mounts", [])]
        volume = mounted[0]
    elif volumes:
        volume = volumes[0]["id"]
    else:
        made = await _call(
            fly,
            "POST",
            f"/apps/{name}/volumes",
            json={
                "name": "galleries",
                "region": REGION,
                "size_gb": VOLUME_GB,
                # A copy would keep photos that were already deleted.
                "auto_backup_enabled": False,
            },
        )
        volume = made["id"]

    progress.step = "machine"
    if machine:
        config = machine_config(
            image if published else machine["config"]["image"], volume, key_sha256
        )
        config["metadata"] = machine["config"].get("metadata", {})
        config["guest"] = machine["config"].get("guest", config["guest"])
        path = f"/apps/{name}/machines/{machine['id']}"
        await _call(fly, "POST", path, json={"config": config})
    else:
        config = machine_config(image, volume, key_sha256)
        body = {"region": REGION, "config": config}
        await _call(fly, "POST", f"/apps/{name}/machines", json=body)


async def _connect(address: str, key: str) -> None:
    until = asyncio.get_running_loop().time() + _WAIT_SECONDS
    while True:
        try:
            async with SessionLocal() as db:
                return await gallery_host.connect(db, address, key)
        except HostProblem as exc:
            # Until the new machine runs, the old one or nobody answers.
            if asyncio.get_running_loop().time() > until:
                raise HostProblem(
                    f"The gallery host does not answer yet. Try again. {exc}"
                ) from exc
        await asyncio.sleep(3)
