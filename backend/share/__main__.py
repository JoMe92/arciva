"""The gallery host on its own: `python -m backend.share`.

    GALLERY_DATA             Folder for galleries and feedback, /data
    GALLERY_PAGES            Folder with the built pages, /app/pages
    GALLERY_KEY_SHA256       SHA-256 of the key with which Arciva publishes. Without it,
                             nobody can
    GALLERY_ADDRESS_HEADER   Header in which the proxy names the visitor, for example
                             Fly-Client-IP. Only if nobody can go around the proxy
    GALLERY_GB_A_DAY         After so much on one day (UTC), downloads pause, 2. What is set
                             in Arciva comes first
    PORT                     8000
"""

from __future__ import annotations

import os
from pathlib import Path

import uvicorn

from .app import create_app
from .proxy import Proxy, TrafficLimit

#: Without a name in the image, like the user of the main image.
_USER = 1000


def _give_up_rights(folder: Path) -> None:
    """A new volume belongs to root. Whoever breaks in should not."""
    if os.getuid() != 0:
        return
    for path in (folder, *folder.rglob("*")):
        os.chown(path, _USER, _USER, follow_symlinks=False)
    os.setgroups([])
    os.setgid(_USER)
    os.setuid(_USER)


def main() -> None:
    os.umask(0o027)
    folder = Path(os.environ.get("GALLERY_DATA", "/data"))
    folder.mkdir(parents=True, exist_ok=True)
    _give_up_rights(folder)
    app = create_app(
        folder,
        Path(os.environ.get("GALLERY_PAGES", "/app/pages")),
        os.environ.get("GALLERY_KEY_SHA256", "").strip().lower() or None,
    )
    limit = float(os.environ.get("GALLERY_GB_A_DAY", "2"))
    served = TrafficLimit(app, app.state.store, int(limit * 1000**3))
    header = os.environ.get("GALLERY_ADDRESS_HEADER", "").strip()
    uvicorn.run(
        Proxy(served, header) if header else served,
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "8000")),
        access_log=False,
        proxy_headers=False,
        server_header=False,
        # So many downloads at a time fit into 256 MB of memory.
        limit_concurrency=100,
        timeout_graceful_shutdown=5,
    )


if __name__ == "__main__":
    main()
