package io.github.jome92.arciva

import android.util.Log
import androidx.annotation.MainThread
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * The way of the WebView to the network, which is closed while there is no server.
 *
 * The WebView asks a server of Google how to fill in the fields of a form. That neither comes to
 * `ServerRequests`, nor does `blockNetworkLoads` or any setting of the WebView prevent it. So it gets
 * a proxy that is not there. The requests of the app itself do not go through the WebView.
 */
object WayOut {
    /** On the phone itself. No other app may listen at a port below 1024. */
    private const val NOWHERE = "127.0.0.1:9"
    private const val PATIENCE_S = 20L

    /** Null as long as this process has changed nothing, as with a server. */
    @Volatile
    private var change: CountDownLatch? = null

    /** A very old WebView cannot. It would show nothing of the interface either. */
    val canClose get() = WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)

    @MainThread
    fun close() {
        if (canClose) change { done -> setProxyOverride(ProxyConfig.Builder().addProxyRule(NOWHERE).build(), Runnable::run, done) }
    }

    /** Whoever begins with a server notices nothing of all this. */
    @MainThread
    fun open() {
        if (change != null) change { done -> clearProxyOverride(Runnable::run, done) }
    }

    private fun change(how: ProxyController.(Runnable) -> Unit) {
        val done = CountDownLatch(1)
        change = done
        try {
            ProxyController.getInstance().how(done::countDown)
        } catch (error: RuntimeException) {
            // Nothing counts it down, so no page is shown.
            Log.w("WayOut", "The WebView did not accept its proxy", error.forLog())
        }
    }

    /**
     * Whether the last change holds. Only then may a page be shown. The answer of the WebView
     * comes to the main thread, so this waits on another one.
     */
    fun isSettled() = change?.await(PATIENCE_S, TimeUnit.SECONDS) != false
}
