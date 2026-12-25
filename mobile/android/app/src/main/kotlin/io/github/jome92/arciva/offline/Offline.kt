package io.github.jome92.arciva.offline

import android.content.Context
import androidx.core.content.edit
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import java.io.File
import java.security.MessageDigest

/** What the server answered, for the server that the app is connected with. */
object Offline {
    /** For pictures that were shown. Those of kept projects may need more. */
    private const val PICTURES = 2L * 1024 * 1024 * 1024

    @Volatile
    var server: OfflineServer? = null
        private set

    @Volatile
    var owner: Owner? = null
        private set

    private fun folder(context: Context) = File(context.filesDir, "answers")

    fun open(context: Context, origin: String?, onChange: (Boolean) -> Unit) {
        val app = context.applicationContext
        if (origin == null) {
            server = null
            owner = null
            return
        }
        // Reading the size of all pictures takes a moment, and nobody waits for it.
        val known = PhoneOwner(app, origin)
        owner = known
        server = OfflineServer(origin, WebCookies(origin), known, checkServer = { Server.check(app, origin) }, onChange = onChange)
        Thread { known.account?.let(known::store)?.trim(PICTURES) }.start()
    }

    fun forgetAll(context: Context) {
        server = null
        owner = null
        settings(context).edit(commit = true) { clear() }
        folder(context).deleteRecursively()
    }

    private fun settings(context: Context) = context.getSharedPreferences("offline", Context.MODE_PRIVATE)

    private class PhoneOwner(private val context: Context, private val origin: String) : Owner {
        @Volatile
        private var known = settings(context).getString("account", null)

        override var account: String?
            get() = known
            set(value) {
                if (known == value) return
                known = value
                settings(context).edit { putString("account", value) }
            }

        override fun store(account: String): AnswerStore {
            val name = MessageDigest.getInstance("SHA-256").digest("$origin $account".toByteArray())
                .joinToString("") { "%02x".format(it) }
            return AnswerStore(File(folder(context), name))
        }
    }
}
