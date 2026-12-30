package io.github.jome92.arciva

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.os.SystemClock
import androidx.annotation.VisibleForTesting
import androidx.core.content.edit
import io.github.jome92.arciva.backup.BackupSchedule
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONException
import org.json.JSONObject

/** The server that this device is connected with. */
object Server {
    /** Where the interface is shown until a server is chosen. The frontend knows this name. */
    const val NONE = "https://arciva.invalid"

    private const val KEY = "origin"
    private const val IDENTITY = "identity"
    private const val ALONE = "alone"
    private const val PARKED = "parked"
    private const val MOVED = "moved"

    /** How long an answer counts while the device stays in the same network. */
    private const val TRUSTED_MS = 10 * 60_000L
    private const val MAX_REDIRECTS = 3
    private val REDIRECTS = setOf(301, 302, 303, 307, 308)

    private fun settings(context: Context) = context.getSharedPreferences("server", Context.MODE_PRIVATE)

    /** The address stays on disk while the library of the phone is open. No worker may use it then. */
    fun saved(context: Context): String? = if (isParked(context)) null else settings(context).getString(KEY, null)

    fun isParked(context: Context) = settings(context).getBoolean(PARKED, false)

    fun canSwitch(context: Context) = canConnect(context) && settings(context).contains(KEY)

    /** The local-only build does not request the permission, even through a dependency. */
    fun canConnect(context: Context) =
        context.checkSelfPermission(Manifest.permission.INTERNET) == PackageManager.PERMISSION_GRANTED

    /** Whether the user has decided to use the app without a server. */
    fun isAlone(context: Context) = isParked(context) || (saved(context) == null && settings(context).getBoolean(ALONE, false))

    /** Whether it was used without one before, and will be again if the server is left. */
    fun wasAlone(context: Context) = saved(context) != null && settings(context).getBoolean(ALONE, false)

    fun startAlone(context: Context) = settings(context).edit(commit = true) { putBoolean(ALONE, true) }

    /** The public key of the server. Null if it has not shown one, such as an older version. */
    fun key(context: Context): String? = settings(context).getString(IDENTITY, null)

    /** Whether another device with its address would be noticed: by its certificate, or by its key. */
    fun isKnown(context: Context): Boolean {
        val origin = saved(context) ?: return false
        return origin.startsWith("https:") || key(context) != null
    }

    /** What the page at this address gets from the one before, see [MovedSettings]. */
    fun moved(context: Context): String? = settings(context).getString(MOVED, null)

    // A check of the server can take seconds. Never wait for it to change libraries.
    private val choice = Any()

    @Volatile
    internal var generation = 0L
        private set

    /** Only the choice and the interface settings travel between the two pages. */
    fun switchLibrary(context: Context, phone: Boolean, moved: String?): Boolean = synchronized(choice) {
        if (!canSwitch(context) || isParked(context) == phone) return false
        val prefs = settings(context)
        val previous = prefs.getString(MOVED, null)
        if (!prefs.edit().putBoolean(PARKED, phone).putString(MOVED, moved).commit()) {
            // Even a failed commit changes the in-memory preferences.
            prefs.edit(commit = true) {
                putBoolean(PARKED, !phone)
                putString(MOVED, previous)
            }
            return false
        }
        trusted = null
        generation++
        true
    }

    /**
     * `identity` is the public key of the server. Without one, the first answer brings it. `moved` is
     * saved in the same step: the next start finds the old address or the new one with its settings.
     * With `alone`, the library of this phone is what comes without a server.
     */
    fun save(context: Context, origin: String?, identity: String? = null, moved: String? = null, alone: Boolean = false) = synchronized(choice) {
        settings(context).edit(commit = true) {
            remove(PARKED)
            if (alone) putBoolean(ALONE, true)
            if (moved == null) remove(MOVED) else putString(MOVED, moved)
            if (origin == null) remove(KEY) else putString(KEY, origin)
            if (identity == null) remove(IDENTITY) else putString(IDENTITY, identity)
        }
        generation++
        trusted = null
    }

    /** An answer of the chosen server, and where the device was then. */
    private class Trusted(val origin: String, val network: Long, val at: Long)

    @Volatile
    private var trusted: Trusted? = null

    /**
     * Has to be called before the login goes to the server. Without HTTPS, it asks the server
     * who it is, and again after the device has moved to another network.
     *
     * With `mayLearn`, the first answer brings the key if there is none yet. Work in the background may
     * not do that where Android finds no internet: anybody could answer there.
     */
    @Throws(IOException::class)
    fun check(context: Context, origin: String, mayLearn: Boolean = true) {
        val before = generation
        if (isParked(context)) throw IOException()
        // Certificates show it already.
        if (origin.startsWith("https:")) return
        if (!mayLearn && key(context) == null) throw UnknownServer()
        val network = context.getSystemService(ConnectivityManager::class.java)?.activeNetwork?.networkHandle ?: 0
        if (isTrusted(origin, network)) return
        // Many requests at once wait for one answer.
        synchronized(this) {
            if (generation != before) throw IOException()
            if (isTrusted(origin, network)) return
            val known = settings(context).getString(IDENTITY, null)
            val identity = ask(origin).identity
            // An older version of the server has none.
            if (known != null && identity != known) throw OtherServer()
            synchronized(choice) {
                if (generation != before) throw IOException()
                if (known == null && identity != null) {
                    settings(context).edit(commit = true) { putString(IDENTITY, identity) }
                    BackupSchedule.followNetwork(context)
                }
                trusted = Trusted(origin, network, SystemClock.elapsedRealtime())
            }
        }
    }

    /** For tests: as if the device had moved to another network. */
    @VisibleForTesting
    fun forgetAnswers() {
        trusted = null
    }

    private fun isTrusted(origin: String, network: Long) = trusted?.let {
        it.origin == origin && it.network == network && SystemClock.elapsedRealtime() - it.at < TRUSTED_MS
    } ?: false

    private fun ask(origin: String): Found {
        val nonce = ServerIdentity.nonce()
        val connection = health(origin, nonce)
        try {
            if (connection.responseCode != 200) throw NotArciva()
            return Found(origin, identityIn(connection, nonce))
        } finally {
            connection.disconnect()
        }
    }

    private fun health(origin: String, nonce: String): HttpURLConnection {
        val connection = URL("$origin/health?nonce=$nonce").openConnection() as HttpURLConnection
        connection.sayWhoAsks()
        connection.connectTimeout = 5_000
        connection.readTimeout = 10_000
        connection.instanceFollowRedirects = false
        return connection
    }

    /** Where Arciva answered, and the public key it has shown to be its own. */
    class Found(val origin: String, val identity: String?)

    /** Looks for Arciva at an origin. Returns the origin that answered, after redirects. */
    @Throws(IOException::class)
    fun find(origin: String): Found {
        var current = origin
        repeat(MAX_REDIRECTS + 1) {
            val nonce = ServerIdentity.nonce()
            val connection = health(current, nonce)
            try {
                if (connection.responseCode in REDIRECTS) {
                    val target = URL(connection.url, connection.getHeaderField("Location") ?: "")
                    val next = ServerAddress.origin(target.toString())
                    val safe = next != null && (next.startsWith("https:") || current.startsWith("http:"))
                    if (!safe || next == current) throw NotArciva()
                    current = next!!
                    return@repeat
                }
                if (connection.responseCode != 200) throw NotArciva()
                return Found(current, identityIn(connection, nonce))
            } finally {
                connection.disconnect()
            }
        }
        throw NotArciva()
    }

    /** The public key of the server, if it has one. */
    private fun identityIn(connection: HttpURLConnection, nonce: String): String? {
        val text = connection.inputStream.reader().use { reader ->
            val start = CharArray(2_000)
            var length = 0
            while (length < start.size) {
                val more = reader.read(start, length, start.size - length)
                if (more < 0) break
                length += more
            }
            String(start, 0, length)
        }
        val answer = try {
            JSONObject(text)
        } catch (_: JSONException) {
            throw NotArciva()
        }
        if (!answer.optBoolean("ok")) throw NotArciva()
        if (!answer.has("identity")) return null
        val identity = answer.optString("identity")
        if (!ServerIdentity.isProof(identity, nonce, answer.optString("proof"))) throw OtherServer()
        return identity
    }

    class NotArciva : IOException()

    /** The server has never shown a key, and may not do it now. */
    class UnknownServer : IOException()

    /** Something else has the address of the server at the moment. */
    class OtherServer : IOException()
}
