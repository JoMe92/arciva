"""Direct API calls stay within the chat's own Arciva application."""

from uuid import uuid4

import httpx
import pytest

from backend.app.services.agent_api import Api, ToolError


@pytest.mark.asyncio
async def test_chat_uses_only_local_api_paths() -> None:
    seen: list[httpx.URL] = []

    async def record(request: httpx.Request) -> httpx.Response:
        seen.append(request.url)
        return httpx.Response(200, json=[])

    async with httpx.AsyncClient(
        base_url="http://arciva", transport=httpx.MockTransport(record)
    ) as client:
        api = Api(client)
        project = uuid4()
        path = f"/v1/projects/{project}/assets/order"
        assert await api.json("GET", path, params={"sort": "added"}) == []
        for other in (
            "https://other.invalid/v1/projects",
            "//other.invalid/v1/projects",
            "/internal",
            "/v1/../internal",
            "/v1/projects#fragment",
        ):
            with pytest.raises(ToolError):
                await api("GET", other)
    assert seen == [httpx.URL(f"http://arciva{path}?sort=added")]
