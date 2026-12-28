package io.github.jome92.arciva

import android.webkit.CookieManager

/** The login of the interface. It stays in the WebView and is never copied anywhere else. */
class WebCookies(private val origin: String) : Cookies {
    private val manager = CookieManager.getInstance()

    override fun read(): String? = manager.getCookie(origin)

    override fun refused() = OldCookies.cleanAfterRefusal(origin)

    override fun write(header: String) {
        manager.setCookie(origin, header)
        manager.flush()
    }
}
