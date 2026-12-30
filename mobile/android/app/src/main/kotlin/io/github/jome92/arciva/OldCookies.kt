package io.github.jome92.arciva

import android.content.Context
import android.util.Log
import android.webkit.CookieManager
import androidx.core.content.edit

/**
 * Another device that had the address of a server without HTTPS can have left cookies here. A few
 * large ones are enough, and the server refuses every request, also a login. Then only those of
 * Arciva stay. Versions before 0.55 took them easily, so it also happens once after the update.
 */
object OldCookies {
    private const val DONE = "cookies-cleaned"
    private const val DAY = 24 * 60 * 60

    /** A cookie of the server, as `security.py` sets it. Android gives only its name and value. */
    private class Own(val name: String, val path: String, days: Int) {
        val rest = "; Path=$path; Max-Age=${days * DAY}; HttpOnly; SameSite=Lax"
    }

    /** The server itself ends a session that is too old. So the full time here prolongs none. */
    private val OWN = listOf(Own("arciva_session", "/", 14), Own("arciva_device", "/auth", 365))

    @Volatile
    private var isCleaned = false

    /** Before anything of the app asks the server. */
    fun cleanOnce(context: Context, cookies: () -> CookieManager = CookieManager::getInstance) {
        val settings = context.getSharedPreferences("server", Context.MODE_PRIVATE)
        if (settings.getBoolean(DONE, false)) return
        val origin = Server.saved(context)
        if (origin == null || !isOpen(origin) || clean(origin, cookies)) settings.edit(commit = true) { putBoolean(DONE, true) }
    }

    /** The checked server finds the cookies too large. Returns whether another try makes sense. Once for each start. */
    @Synchronized
    fun cleanAfterRefusal(origin: String): Boolean {
        if (isCleaned || !isOpen(origin)) return false
        isCleaned = true
        return clean(origin)
    }

    private fun isOpen(origin: String) = origin.startsWith("http:")

    /** Returns whether the login is there again. */
    private fun clean(origin: String, cookies: () -> CookieManager = CookieManager::getInstance): Boolean {
        val manager = try {
            cookies()
        } catch (error: RuntimeException) {
            // There is no WebView, such as while Android updates it. The app has to start anyway.
            Log.w("ArcivaCookies", "The cookies could not be cleaned", error.forLog())
            return false
        }
        val kept = own { path -> manager.getCookie(origin + path) }
        // Android does one after the other.
        manager.removeAllCookies(null)
        kept.forEach { manager.setCookie(origin, it) }
        manager.flush()
        return own { path -> manager.getCookie(origin + path) } == kept
    }

    /** What has to be set again. Of two with the same name, the server takes the last. */
    fun own(cookiesAt: (path: String) -> String?): List<String> = OWN.mapNotNull { own ->
        cookiesAt(own.path).orEmpty().split(";").map(String::trim).lastOrNull { it.startsWith("${own.name}=") }?.let { it + own.rest }
    }
}
