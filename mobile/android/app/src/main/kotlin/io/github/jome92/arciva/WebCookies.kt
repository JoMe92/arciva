package io.github.jome92.arciva

import android.webkit.CookieManager

/** The login of the interface. It stays in the WebView and is never copied anywhere else. */
class WebCookies(private val origin: String) : Cookies {
    /** Android has no WebView for a moment while it updates it. */
    private val manager by lazy {
        try {
            open()
        } catch (error: RuntimeException) {
            throw LoginUnreadable(error)
        }
    }

    override fun read(): String? = manager.getCookie(origin)

    override fun write(header: String) {
        manager.setCookie(origin, header)
        manager.flush()
    }

    companion object {
        /** Another one only in tests. */
        @Volatile
        internal var open: () -> CookieManager = CookieManager::getInstance
    }
}
