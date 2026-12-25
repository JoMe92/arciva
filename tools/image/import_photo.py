"""Sets up an account on a running server and imports a photo, like somebody new.

`check.sh` runs it in the container, so this needs nothing but the image. An error here
means that nobody could import a photo with this image, whatever its parts can do.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import struct
import sys
import time
from io import BytesIO

import httpx
from PIL import Image

HOST = os.environ["ARCIVA_DOMAIN"]
WAIT_SECONDS = 120
PASSWORD = {"password": "only-for-this-check-1"}


def _photo() -> bytes:
    buffer = BytesIO()
    Image.linear_gradient("L").resize((1200, 800)).convert("RGB").save(buffer, "JPEG")
    return buffer.getvalue()


def _code(secret: str) -> str:
    """What the application on the phone of the owner shows."""
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    digest = hmac.new(key, struct.pack(">Q", int(time.time()) // 30), hashlib.sha1)
    at = digest.digest()[-1] & 15
    number = struct.unpack(">I", digest.digest()[at : at + 4])[0] & 0x7FFFFFFF
    return f"{number % 10**6:06}"


def main() -> None:
    cookies: dict[str, str] = {}

    def remember(response: httpx.Response) -> None:
        # They are for HTTPS only, which ends in front of this container.
        for cookie in response.headers.get_list("set-cookie"):
            name, _, value = cookie.split(";")[0].partition("=")
            cookies[name] = value

    def show(request: httpx.Request) -> None:
        request.headers["Cookie"] = "; ".join(f"{k}={v}" for k, v in cookies.items())

    with httpx.Client(
        base_url="http://127.0.0.1:8000",
        headers={"Host": HOST, "Origin": f"https://{HOST}"},
        event_hooks={"request": [show], "response": [remember]},
        timeout=60,
    ) as server:

        def ask(method: str, path: str, **more) -> httpx.Response:
            answer = server.request(method, path, **more)
            if answer.is_error:
                sys.exit(f"{method} {path}: {answer.status_code} {answer.text[:300]}")
            return answer

        account = {"email": "owner@example.com", **PASSWORD}
        code = os.environ["SETUP_CODE"]
        ask("POST", "/auth/signup", json={**account, "setup_code": code})
        own = {"own_password": PASSWORD["password"]}
        secret = ask("POST", "/auth/second-factor", json=own).json()["secret"]
        ask("PUT", "/auth/second-factor", json={"code": _code(secret)})

        photo = _photo()
        about = {"filename": "a.jpg", "size_bytes": len(photo), "mime": "image/jpeg"}
        begun = ask("POST", "/v1/uploads/init", json=about).json()
        asset, token = begun["asset_id"], {"X-Upload-Token": begun["upload_token"]}
        ask("PUT", f"/v1/uploads/{asset}", content=photo, headers=token)
        done = {"asset_id": asset}
        ask("POST", "/v1/uploads/complete", json=done, headers=token)

        end = time.monotonic() + WAIT_SECONDS
        while (state := ask("GET", "/v1/processing").json())["waiting"]:
            if time.monotonic() > end:
                sys.exit(f"The photo is still not imported: {state}")
            time.sleep(1)
        if state["broken"]:
            sys.exit(f"The photo could not be imported: {state['broken']}")
        preview = ask("GET", f"/v1/assets/{asset}/preview").content
        with Image.open(BytesIO(preview)) as picture:
            print("Import: fine,", "x".join(map(str, picture.size)))


if __name__ == "__main__":
    main()
