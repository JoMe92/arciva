package io.github.jome92.arciva

import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebViewClient
import io.github.jome92.arciva.phone.PhonePictures

/**
 * The interface comes from the app, but has the address of the server. So the API is where the
 * interface expects it, and the login works as in a browser. Only requests for the API leave
 * the device. Photos of the phone have addresses of their own.
 */
class ServerRequests(bridge: Bridge) : BridgeWebViewClient(bridge) {
    private val pictures = PhonePictures(bridge.context)

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val path = request.url.path.orEmpty()
        return when {
            isForServer(path) -> null
            path.startsWith(PhonePictures.PATH) -> pictures.answer(request.url)
            else -> super.shouldInterceptRequest(view, request)
        }
    }

    companion object {
        fun isForServer(path: String) =
            path.startsWith("/v1/") || path.startsWith("/auth/") || path == "/health"
    }
}
