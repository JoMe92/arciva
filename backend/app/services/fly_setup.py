"""Sets up a gallery host in the account of the user at Fly.io.

The token of the user is only used while this runs. It is never stored or logged.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import re
import secrets
from typing import Any, Literal, NamedTuple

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
_ADDRESS = re.compile(r"https://([a-z0-9-]+)\.fly\.dev")
_REFUSED = "Fly.io does not accept this token."
_INVALID = (
    "Fly.io does not accept this token. Paste all of it, with “FlyV1” at the "
    "beginning, and check that it has not expired."
)
_TAKEN = "This name is taken. Choose another one."
_WRONG_KIND = (
    "This token may not set up anything in your organisation. "
    "Create one for the organisation."
)

#: Whether Fly.io can load the image. "unknown": the registry did not answer.
ImageState = Literal["ready", "missing", "unknown"]


#: Of one platform or of several, as built by Docker or by others.
_MANIFESTS = (
    "application/vnd.oci.image.index.v1+json",
    "application/vnd.oci.image.manifest.v1+json",
    "application/vnd.docker.distribution.manifest.list.v2+json",
    "application/vnd.docker.distribution.manifest.v2+json",
)


class _Refused(HostProblem):
    """Fly.io says the same for a wrong token and for what the token does not reach."""


class Progress:
    """What the settings show meanwhile. One setup at a time."""

    running = False
    step: str | None = None
    error: str | None = None
    _task: asyncio.Task | None = None


progress = Progress()
transport: httpx.AsyncBaseTransport | None = None


def start(token: str, name: str, organisation: str, existing: bool = False) -> None:
    """With `existing`, only a gallery host that is there already is connected."""
    if progress.running:
        raise HostProblem("The setup is running already.")
    if not NAME.fullmatch(name):
        raise HostProblem(
            "Use 3 to 30 small letters, digits and hyphens for the name, "
            "beginning with a letter."
        )
    progress.running, progress.error, progress.step = True, None, "app"
    # Kept, because Python may otherwise drop a running task.
    progress._task = asyncio.create_task(
        _run(token.strip(), name, organisation, existing)
    )


async def _run(token: str, name: str, organisation: str, existing: bool) -> None:
    try:
        await set_up(token, name, organisation, existing)
    except HostProblem as exc:
        progress.error = str(exc)
    except Exception:
        logger.exception("fly.io: the setup has failed")
        progress.error = "The setup has failed. Please try again."
    finally:
        progress.running, progress.step = False, None


async def _call(
    client: httpx.AsyncClient,
    method: str,
    path: str,
    refusal: str = _REFUSED,
    **options: Any,
) -> Any:
    """None if it does not exist."""
    try:
        response = await client.request(method, f"{API}{path}", **options)
    except httpx.HTTPError as exc:
        raise HostProblem("Fly.io cannot be reached.") from exc
    if response.status_code == 404:
        return None
    if response.status_code in (401, 403):
        raise _Refused(refusal)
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
    if "taken" in reason.lower():
        raise HostProblem(_TAKEN)
    raise HostProblem(f"Fly.io did not accept it: {reason or response.status_code}")


def image_name() -> str:
    """A package of its own, so that it can be public while the image of Arciva is not.

    Up to 0.54.0 it was the tag `gallery-host-VERSION` of the image of Arciva.
    """
    wanted = get_settings().gallery_host_image
    return wanted or f"ghcr.io/jome92/arciva-gallery-host:{VERSION}"


async def image_state() -> ImageState:
    async with httpx.AsyncClient(timeout=15, transport=transport) as client:
        return await _image_state(client, image_name())


async def _image_state(client: httpx.AsyncClient, image: str) -> ImageState:
    """Asks like Fly.io does, without a login."""
    registry, _, name = image.partition("/")
    if registry != "ghcr.io":
        return "ready"
    # After "@" comes a digest, which counts more than a tag before it.
    name, _, digest = name.partition("@")
    path, _, tag = name.partition(":")
    try:
        ticket = await client.get(
            "https://ghcr.io/token",
            params={"service": "ghcr.io", "scope": f"repository:{path}:pull"},
        )
        if ticket.status_code in (401, 403, 404):
            return "missing"
        ticket.raise_for_status()
        found = await client.head(
            f"https://ghcr.io/v2/{path}/manifests/{digest or tag or 'latest'}",
            headers={
                "Authorization": f"Bearer {ticket.json().get('token', '')}",
                "Accept": ", ".join(_MANIFESTS),
            },
        )
    except (httpx.HTTPError, ValueError):
        return "unknown"
    if found.status_code == 200:
        return "ready"
    return "missing" if found.status_code in (401, 403, 404) else "unknown"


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


def _client(token: str) -> httpx.AsyncClient:
    # The first word is easily left out when copying, but belongs to the token.
    if token.startswith("fm") and "_" in token[:6]:
        token = f"FlyV1 {token}"
    scheme = "" if token.startswith("FlyV1 ") else "Bearer "
    return httpx.AsyncClient(
        timeout=90,
        transport=transport,
        headers={"Authorization": f"{scheme}{token}"},
    )


async def set_up(
    token: str, name: str, organisation: str, existing: bool = False
) -> None:
    """Can be repeated: it goes on with what is there."""
    key = secrets.token_urlsafe(32)
    key_sha256 = hashlib.sha256(key.encode()).hexdigest()
    image = Image(image_name(), await image_state())
    async with _client(token) as fly:
        await _prepare(fly, name, organisation, image, key_sha256, existing)
    progress.step = "start"
    await _connect(f"https://{name}.fly.dev", key)


class Image(NamedTuple):
    name: str
    state: ImageState


async def _why_refused(
    fly: httpx.AsyncClient, organisation: str, existing: bool
) -> str:
    """Asks for something without the name, to tell a bad token from a taken name."""
    try:
        listed = await _call(
            fly, "GET", "/apps", params={"org_slug": organisation}, refusal=_INVALID
        )
    except _Refused as exc:
        if existing:
            return (
                "Fly.io does not accept this token for this name. Check the name, and "
                "that you pasted all of the token, with “FlyV1” at the beginning."
            )
        return str(exc)
    if listed is None:
        return _WRONG_KIND
    if existing:
        return (
            "Your token does not reach an application with this name. Check the name."
        )
    return _TAKEN


async def _machine(fly: httpx.AsyncClient, name: str) -> dict[str, Any] | None:
    """The one of the gallery host. Nothing of another application is touched."""
    machines = await _call(fly, "GET", f"/apps/{name}/machines")
    if not machines:
        return None
    if "GALLERY_ADDRESS_HEADER" not in machines[0]["config"].get("env", {}):
        raise HostProblem("There is another application with this name.")
    return machines[0]


async def _prepare(
    fly: httpx.AsyncClient,
    name: str,
    organisation: str,
    image: Image,
    key_sha256: str,
    existing: bool,
) -> None:
    try:
        app = await _call(fly, "GET", f"/apps/{name}")
    except _Refused:
        raise HostProblem(await _why_refused(fly, organisation, existing)) from None
    machine = await _machine(fly, name) if app is not None else None
    if existing and not machine:
        raise HostProblem(
            "There is no gallery host with this name. Check the name, or set up a new "
            "one."
        )
    if not machine and image.state == "missing":
        raise HostProblem(
            "The gallery host of this version of Arciva is not published yet."
        )
    if not machine and image.state == "unknown":
        raise HostProblem(
            "Arciva cannot check the gallery host, because GitHub does not answer. "
            "Try again later."
        )
    if app is None:
        body = {"app_name": name, "org_slug": organisation}
        await _call(fly, "POST", "/apps", json=body, refusal=_WRONG_KIND)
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
        before = machine["config"]
        config = machine_config(
            image.name if image.state == "ready" else before["image"],
            volume,
            key_sha256,
        )
        # Somebody may have set another limit there.
        limit = before["env"].get("GALLERY_GB_A_DAY")
        if limit:
            config["env"]["GALLERY_GB_A_DAY"] = limit
        config["metadata"] = machine["config"].get("metadata", {})
        config["guest"] = machine["config"].get("guest", config["guest"])
        path = f"/apps/{name}/machines/{machine['id']}"
        await _call(fly, "POST", path, json={"config": config})
    else:
        config = machine_config(image.name, volume, key_sha256)
        body = {"region": REGION, "config": config}
        await _call(fly, "POST", f"/apps/{name}/machines", json=body)


def name_in(address: str | None) -> str | None:
    """The name of the application at Fly.io, if the gallery host runs there."""
    found = _ADDRESS.fullmatch(address or "")
    return found[1] if found else None


async def enlarge(token: str, name: str, size_gb: int) -> None:
    """Costs money each month, and cannot be taken back: a volume never shrinks."""
    if progress.running:
        raise HostProblem("The setup is running already.")
    async with _client(token.strip()) as fly:
        machine = await _machine(fly, name)
        mounts = machine["config"].get("mounts") if machine else None
        if not machine or not mounts:
            raise HostProblem("There is no gallery host with this name at Fly.io.")
        path = f"/apps/{name}/volumes/{mounts[0]['volume']}"
        volume = await _call(fly, "GET", path)
        if volume is None:
            raise HostProblem("There is no gallery host with this name at Fly.io.")
        if volume["size_gb"] >= size_gb:
            raise HostProblem(
                f"The storage has {volume['size_gb']} GB already. "
                "It can only become larger."
            )
        done = await _call(fly, "PUT", f"{path}/extend", json={"size_gb": size_gb})
        if done is None:
            raise HostProblem("There is no gallery host with this name at Fly.io.")
        if done.get("needs_restart") and machine.get("state") == "started":
            restart = f"/apps/{name}/machines/{machine['id']}/restart"
            try:
                await _call(fly, "POST", restart)
            except HostProblem:
                # The storage is larger already. The next start brings it, and the
                # machine sleeps whenever nobody looks.
                logger.warning("fly.io: the gallery host could not be restarted")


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
