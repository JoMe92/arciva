package io.github.jome92.arciva.offline

import android.content.Context
import androidx.core.content.edit
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import io.github.jome92.arciva.backup.RuleOwners
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.share.SharedFolder
import io.github.jome92.arciva.share.SharedPhotos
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

    /**
     * Who is known, for the whole app. A page that was closed may still wait for an answer, and a
     * logout in the next page has to count for it as well.
     */
    private val lock = Any()

    @Volatile
    private var logouts = 0

    /** The server of `account`. Whoever still asks another one knows nobody. */
    @Volatile
    private var origin: String? = null

    @Volatile
    private var account: String? = null

    private fun folder(context: Context) = File(context.filesDir, "answers")

    fun open(context: Context, origin: String?, onChange: (Boolean) -> Unit) {
        val app = context.applicationContext
        // A restart while using the gallery must not clean up the answers or shares of the account.
        if (Server.isParked(app)) return
        // Also if the app has ended while its server was left.
        if (origin == null) leaveServer(app)
        endBrokenLogout(app)
        val left = putAway(app, origin)
        if (left.isNotEmpty()) Thread { left.forEach { it.deleteRecursively() } }.start()
        if (origin == null) return
        synchronized(lock) {
            this.origin = origin
            account = settings(app).getString(ACCOUNT, null)
        }
        // Reading the size of all pictures takes a moment, and nobody waits for it.
        val known = PhoneOwner(app, origin)
        owner = known
        val data = PhoneData.of(app)
        server = OfflineServer(
            origin, WebCookies(app, origin), known,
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

    /** Who is logged in, as far as this phone knows. */
    fun account(context: Context): String? = if (Server.isParked(context)) null else settings(context).getString(ACCOUNT, null)

    /**
     * Invalidate outstanding answers as at logout, but keep the login, pictures and queued changes.
     * The next cloud page reopens the same files after checking who owns them.
     */
    fun switchLibrary(context: Context, phone: Boolean, moved: String?): Boolean = synchronized(lock) {
        if (isSending || !Server.switchLibrary(context, phone, moved)) return false
        logouts++
        origin = null
        account = null
        owner = null
        server = null
        true
    }

    /** Who is known here, as a name for files. Another server has other accounts. */
    fun known(context: Context): String? =
        if (Server.isAlone(context)) SharedFolder.PHONE else keyOf(Server.saved(context), settings(context).getString(ACCOUNT, null))

    private fun keyOf(origin: String?, account: String?) =
        if (origin == null || account == null) null else hash("$origin $account")

    /**
     * What a logout could not delete, because the app has ended, and what belongs to another
     * server or account. After a login that has ended, everything stays for its account. The
     * folders get other names here, before anybody can log in. Changes that were not sent yet are
     * not among them, but in the local library.
     */
    private fun putAway(context: Context, origin: String?): List<File> {
        val settings = settings(context)
        val kept = listOf(ACCOUNT, ENDED).mapNotNullTo(HashSet()) { keyOf(origin, settings.getString(it, null)) }
        // The phone alone gets nothing that waits for the next login, or that an earlier version kept.
        val account = if (origin == null) null else known(context)
        return SharedPhotos.folder(context).start(account, kept + SharedFolder.PHONE) +
            folder(context).putAway { it.name in kept } + context.filesDir.putAway { true }
    }

    /** The page that sends the last changes of a logout, and asks the server to end the login. */
    @Volatile
    private var isSending = false

    /**
     * Somebody has tapped on "Log out". The mark is written before anything else happens, because
     * the app can end at any moment. The next start then shows nothing of the account.
     */
    fun beginLogout(context: Context) {
        isSending = true
        settings(context).edit(commit = true) { putBoolean(LEAVING, true) }
    }

    /** The server did not end the login, so the account stays. */
    fun cancelLogout(context: Context) {
        settings(context).edit(commit = true) { remove(LEAVING) }
        isSending = false
    }

    /** The page has closed. What is left of its logout is for the next one, also if the backup still runs. */
    fun pageIsGone() {
        isSending = false
    }

    /**
     * Whether the app has ended in the middle of a logout. The login may still be valid on the
     * server, but nobody uses it here any more, except to end it.
     */
    fun isLoggingOut(context: Context) = !isSending && settings(context).getBoolean(LEAVING, false)

    /** Before the folders are looked at: what is kept is for nobody any more. */
    private fun endBrokenLogout(context: Context) {
        isSending = false
        if (isLoggingOut(context)) forgetAccount(context)
    }

    private fun forgetAccount(context: Context) = synchronized(lock) {
        account = null
        // Later than the account, see `Asker`.
        logouts++
        settings(context).edit(commit = true) {
            remove(ACCOUNT)
            remove(ENDED)
        }
    }

    /** Somebody has logged out. */
    fun leave(context: Context) {
        val left = known(context) ?: keyOf(Server.saved(context), settings(context).getString(ENDED, null))
        server?.clear()
        SharedPhotos.folder(context).forgetAll(left)
        PhoneData.forgetPage(context)
        cancelLogout(context)
    }

    /** The server is not chosen any more. The next start does what is left of this. */
    fun leaveServer(context: Context) {
        // Otherwise an answer that is still on its way would be kept afterwards.
        server?.clear()
        PhoneData.forgetPage(context)
        server = null
        owner = null
        // Nobody can end this login any more. Without it, the same server asks for a new one.
        if (settings(context).getBoolean(LEAVING, false)) WebCookies.forgetAll()
        isSending = false
        synchronized(lock) {
            forgetAccount(context)
            origin = null
            settings(context).edit(commit = true) { clear() }
        }
        SharedPhotos.folder(context).start(null, setOf(SharedFolder.PHONE)).forEach { it.deleteRecursively() }
        folder(context).vanish()
    }

    private const val ACCOUNT = "account"
    private const val ENDED = "ended"
    private const val LEAVING = "leaving"

    private fun settings(context: Context) = context.getSharedPreferences("offline", Context.MODE_PRIVATE)

    private class PhoneOwner(private val context: Context, private val origin: String) : Owner {
        private val isHere get() = Offline.origin == origin

        override val lock get() = Offline.lock

        override val logouts get() = Offline.logouts

        override var account: String?
            get() = Offline.account.takeIf { isHere }
            set(value) = synchronized(lock) {
                if (!isHere || Offline.account == value) return
                Offline.account = value
                // At once, as the next start goes by it.
                settings(context).edit(commit = true) {
                    putString(ACCOUNT, value)
                    if (value != null) remove(ENDED)
                }
                keyOf(origin, value)?.let(SharedPhotos.folder(context)::adopt)
            }

        override var ended: String?
            get() = settings(context).getString(ENDED, null)
            set(value) = settings(context).edit(commit = true) { putString(ENDED, value) }

        override fun leave() = forgetAccount(context)

        override fun store(account: String) = AnswerStore(File(folder(context), keyOf(origin, account)!!))
    }
}
