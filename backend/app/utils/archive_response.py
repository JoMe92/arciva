"""Sending a ZIP archive, so that an interrupted download can continue."""

from __future__ import annotations

from urllib.parse import quote

from fastapi import HTTPException
from fastapi.responses import StreamingResponse

from ..services.http_range import parse_range
from ..services.originals_archive import Archive


def send_archive(
    archive: Archive,
    etag: str,
    filename: str,
    range_header: str | None,
    if_range: str | None,
) -> StreamingResponse:
    headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "Content-Disposition": _attachment(filename),
        "ETag": etag,
    }
    part = None
    # Another archive has to be sent from its start.
    if range_header and if_range in (None, etag):
        try:
            part = parse_range(range_header, archive.size)
        except ValueError:
            raise HTTPException(
                416,
                "There is no such part of the archive.",
                headers={"Content-Range": f"bytes */{archive.size}"},
            ) from None
    start, stop = part or (0, archive.size)
    if part:
        headers["Content-Range"] = f"bytes {start}-{stop - 1}/{archive.size}"
    return StreamingResponse(
        archive.write(start, stop),
        status_code=206 if part else 200,
        media_type="application/zip",
        headers={**headers, "Content-Length": str(stop - start)},
    )


def _attachment(filename: str) -> str:
    """Headers are ASCII, so other names are given in a second form as well."""
    plain = "".join(c if c.isascii() and c not in '"\\' else "_" for c in filename)
    if plain == filename:
        return f'attachment; filename="{filename}"'
    return f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(filename)}"
