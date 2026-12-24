package io.github.jome92.arciva

import android.content.Context
import androidx.core.content.edit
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
    private const val MAX_REDIRECTS = 3
    private val REDIRECTS = setOf(301, 302, 303, 307, 308)

    private fun settings(context: Context) = context.getSharedPreferences("server", Context.MODE_PRIVATE)

    fun saved(context: Context): String? = settings(context).getString(KEY, null)

    fun save(context: Context, origin: String?) = settings(context).edit(commit = true) {
        if (origin == null) remove(KEY) else putString(KEY, origin)
    }

    /** Looks for Arciva at an origin. Returns the origin that answered, after redirects. */
    @Throws(IOException::class)
    fun find(origin: String): String {
        var current = origin
        repeat(MAX_REDIRECTS + 1) {
            val connection = URL("$current/health").openConnection() as HttpURLConnection
            try {
                connection.connectTimeout = 5_000
                connection.readTimeout = 10_000
                connection.instanceFollowRedirects = false
                if (connection.responseCode in REDIRECTS) {
                    val target = URL(connection.url, connection.getHeaderField("Location") ?: "")
                    val next = ServerAddress.origin(target.toString())
                    val safe = next != null && (next.startsWith("https:") || current.startsWith("http:"))
                    if (!safe || next == current) throw NotArciva()
                    current = next!!
                    return@repeat
                }
                if (connection.responseCode != 200 || !isArciva(connection)) throw NotArciva()
                return current
            } finally {
                connection.disconnect()
            }
        }
        throw NotArciva()
    }

    private fun isArciva(connection: HttpURLConnection): Boolean {
        val start = CharArray(1_000)
        val length = connection.inputStream.reader().use { it.read(start) }
        return try {
            JSONObject(String(start, 0, maxOf(length, 0))).optBoolean("ok")
        } catch (_: JSONException) {
            false
        }
    }

    class NotArciva : IOException()
}
