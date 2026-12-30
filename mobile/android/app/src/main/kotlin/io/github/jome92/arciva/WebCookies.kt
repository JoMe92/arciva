package io.github.jome92.arciva

import android.content.Context
import android.webkit.CookieManager
import io.github.jome92.arciva.offline.Offline

/** The login of the interface. It stays in the WebView and is never copied anywhere else. */
class WebCookies(private val context: Context, private val origin: String) : Cookies {
    private val page = Server.generation

    /** Android has no WebView for a moment while it updates it. */
    private val manager by lazy {
        try {
            open()
        } catch (error: RuntimeException) {
            throw LoginUnreadable(error)
        }
    }

    /** After a logout that broke off, the backup must not go on with it. */
    override fun read(): String? =
        if (page != Server.generation || Server.isParked(context) || Offline.isLoggingOut(context)) null else manager.getCookie(origin)

    override fun refused() = page == Server.generation && !Server.isParked(context) && OldCookies.cleanAfterRefusal(origin)

    override fun write(header: String) {
        // A worker can still hear from the cloud after the phone has opened its own library.
        if (page != Server.generation || Server.isParked(context)) return
        manager.setCookie(origin, header)
        manager.flush()
    }

    companion object {
        /** Another one only in tests. */
        @Volatile
        internal var open: () -> CookieManager = CookieManager::getInstance

        /**
         * Android writes cookies only after a while. An app that ends before that has forgotten a
         * login, or still has one that was ended.
         */
        fun save() = CookieManager.getInstance().flush()

        fun forgetAll() = CookieManager.getInstance().run {
            removeAllCookies(null)
            flush()
        }
    }
}
