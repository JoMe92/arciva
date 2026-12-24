package io.github.jome92.arciva

import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebViewClient

/**
 * The interface comes from the app, but has the address of the server. So the API is where the
 * interface expects it, and the login works as in a browser. Only requests for the API leave
 * the device.
 */
class ServerRequests(bridge: Bridge) : BridgeWebViewClient(bridge) {
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
        if (isForServer(request.url.path.orEmpty())) null else super.shouldInterceptRequest(view, request)

    companion object {
        fun isForServer(path: String) =
            path.startsWith("/v1/") || path.startsWith("/auth/") || path == "/health"
    }
}
