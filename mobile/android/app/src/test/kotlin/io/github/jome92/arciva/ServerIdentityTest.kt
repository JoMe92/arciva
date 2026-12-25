package io.github.jome92.arciva

import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerIdentityTest {
    // Made by backend/app/services/identity.py.
    private val identity =
        "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAED8xz31VhOILuQJEDc7pb02vZe1cf" +
            "P13jh5mfEyxT+bdOAkOZ9QblDHQ+pj9hwPtyRlHS7GHvUZU3xCdF5h5nWQ=="
    private val nonce = "Zm9vYmFyZm9vYmFyZm9vYmFy"
    private val proof =
        "MEYCIQDmi2VyKUu+JqTrCjFCsqE1w/liM3lwKMc4SLiQQm9+XgIhAOThN1AqOz/N43U//V1l+h7yxNJRmnDqpIFAjudnzq+/"

    @Test
    fun acceptsWhatTheServerSigned() = assertTrue(ServerIdentity.isProof(identity, nonce, proof))

    @Test
    fun refusesAnOldAnswer() = assertFalse(ServerIdentity.isProof(identity, ServerIdentity.nonce(), proof))

    @Test
    fun refusesWhatIsNoSignature() {
        for (broken in listOf("", "?", "AAAA", proof.dropLast(8))) {
            assertFalse(broken, ServerIdentity.isProof(identity, nonce, broken))
            assertFalse(broken, ServerIdentity.isProof(broken, nonce, proof))
        }
    }

    @Test
    fun asksEachTimeWithAnotherNumber() {
        val nonce = ServerIdentity.nonce()
        assertTrue(nonce, Regex("[A-Za-z0-9_-]{43}").matches(nonce))
        assertNotEquals(nonce, ServerIdentity.nonce())
    }
}
