package io.github.jome92.arciva

import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

/**
 * Shows that a server is the one that the user has chosen, also without HTTPS: it signs a number
 * that only this device knows. In a foreign network, another device can have the same address.
 */
object ServerIdentity {
    /** A number for one question. */
    fun nonce(): String {
        val bytes = ByteArray(32).also(SecureRandom()::nextBytes)
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }

    /** Whether the server with this public key has signed the number. */
    fun isProof(identity: String, nonce: String, proof: String): Boolean = try {
        val key = KeyFactory.getInstance("EC")
            .generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(identity)))
        Signature.getInstance("SHA256withECDSA").run {
            initVerify(key)
            update("arciva-identity-1\n$nonce".toByteArray())
            verify(Base64.getDecoder().decode(proof))
        }
    } catch (_: GeneralSecurityException) {
        false
    } catch (_: IllegalArgumentException) {
        // No Base64.
        false
    }
}
