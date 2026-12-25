import secrets

import pytest

from backend.app.services import identity


@pytest.mark.asyncio
async def test_health_ok(client):
    r = await client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"ok": True}


@pytest.mark.asyncio
async def test_server_shows_who_it_is(client, test_settings):
    nonce = secrets.token_urlsafe(32)
    answer = (await client.get("/health", params={"nonce": nonce})).json()
    assert answer["identity"] == identity.public_key(test_settings.secret_key)
    assert identity.is_proof(answer["identity"], nonce, answer["proof"])
    # Neither an old answer nor another server.
    other = secrets.token_urlsafe(32)
    assert not identity.is_proof(answer["identity"], other, answer["proof"])
    stranger = identity.public_key("another secret")
    assert not identity.is_proof(stranger, nonce, answer["proof"])
    assert not identity.is_proof("broken", nonce, "broken")


@pytest.mark.asyncio
@pytest.mark.parametrize("nonce", ["", "short", "x" * 200, "a b" * 10])
async def test_only_random_numbers_are_signed(client, nonce):
    answer = await client.get("/health", params={"nonce": nonce})
    assert answer.status_code == 422
