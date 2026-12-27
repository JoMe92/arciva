package io.github.jome92.arciva.library

import android.content.Context
import android.util.Base64
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Tells whether two libraries belong to the same login, without keeping its address. The account
 * has another ID on each server, so only the email can say it. The secret stays in the app:
 * otherwise anyone with the file of the library could try addresses.
 */
object LoginMark {
    private const val SECRET = "secret"
    private const val ALGORITHM = "HmacSHA256"

    fun of(context: Context, email: String): String {
        val settings = context.getSharedPreferences("library", Context.MODE_PRIVATE)
        val secret = synchronized(this) {
            settings.getString(SECRET, null) ?: Base64.encodeToString(ByteArray(32).also(SecureRandom()::nextBytes), Base64.NO_WRAP)
                .also { check(settings.edit().putString(SECRET, it).commit()) { "The phone is full." } }
        }
        return of(secret, email)
    }

    fun of(secret: String, email: String): String = Mac.getInstance(ALGORITHM).run {
        init(SecretKeySpec(secret.toByteArray(), ALGORITHM))
        doFinal(email.trim().lowercase().toByteArray()).joinToString("") { "%02x".format(it) }
    }
}
