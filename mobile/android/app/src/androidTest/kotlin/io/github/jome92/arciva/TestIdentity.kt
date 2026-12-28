package io.github.jome92.arciva

import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.util.Base64
import org.json.JSONObject

/** How a server shows who it is. */
object TestIdentity {
    fun newKey(): KeyPair = KeyPairGenerator.getInstance("EC").apply { initialize(256) }.generateKeyPair()

    /** The answer of `/health`. Without a key, that of an older server. */
    fun health(key: KeyPair?, nonce: String?): String {
        val answer = JSONObject().put("ok", true)
        if (key != null) {
            val proof = Signature.getInstance("SHA256withECDSA").run {
                initSign(key.private)
                update("arciva-identity-1\n$nonce".toByteArray())
                sign()
            }
            answer.put("identity", publicKey(key)).put("proof", Base64.getEncoder().encodeToString(proof))
        }
        return answer.toString()
    }

    fun publicKey(key: KeyPair): String = Base64.getEncoder().encodeToString(key.public.encoded)
}
