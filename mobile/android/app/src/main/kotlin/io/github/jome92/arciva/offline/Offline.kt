package io.github.jome92.arciva.offline

import android.content.Context
import androidx.core.content.edit
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import io.github.jome92.arciva.backup.RuleOwners
import io.github.jome92.arciva.data.PhoneData
import java.io.File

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

    /**
     * Who uses the app now. Without a server, all of it belongs to the phone. Null if there is a
     * server and nobody is logged in.
     */
    fun viewer(context: Context): String? = if (Server.saved(context) == null) RuleOwners.PHONE else owner?.account

    /** Told about pictures that are on this phone now. */
    @Volatile
    var onPicture: (path: String) -> Unit = {}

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
        val data = PhoneData.of(app)
        server = OfflineServer(
            origin, WebCookies(origin), known,
            checkServer = { Server.check(app, origin) },
            // Lists count for the month, too, so the interface may not know yet that it is used up.
            mayCross = { data.look().state },
            onPicture = { path, bytes, isKept ->
                data.addPicture(bytes.toLong())
                if (isKept) onPicture(path)
            },
            onChange = onChange,
        )
        Thread { known.account?.let(known::store)?.trim(PICTURES) }.start()
    }

    fun forgetAll(context: Context) {
        // Otherwise an answer that is still on its way would be kept afterwards.
        server?.clear()
        PhoneData.forgetPage(context)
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

        override fun store(account: String) = AnswerStore(File(folder(context), hash("$origin $account")))
    }
}
