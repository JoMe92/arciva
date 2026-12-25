package io.github.jome92.arciva

import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebViewClient
import io.github.jome92.arciva.phone.PhonePictures
import java.io.IOException
import org.json.JSONObject

/**
 * The interface comes from the app, but has the address of the server. So the API is where the
 * interface expects it, and the login works as in a browser. Only requests for the API leave
 * the device. Photos of the phone have addresses of their own.
 */
class ServerRequests(bridge: Bridge) : BridgeWebViewClient(bridge) {
    private val context = bridge.context
    private val pictures = PhonePictures(context)

    /** Runs on a thread of its own, so waiting for the network is fine. */
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val path = request.url.path.orEmpty()
        val origin = Server.saved(context)
        // Photos of the phone and the login are only for the interface and its server.
        if (origin == null || ServerAddress.origin("${request.url.scheme}://${request.url.encodedAuthority}") != origin) {
            return super.shouldInterceptRequest(view, request)
        }
        return when {
            isForServer(path) -> refuse(origin)
            path.startsWith(PhonePictures.PATH) -> pictures.answer(request.url)
            else -> super.shouldInterceptRequest(view, request)
        }
    }

    /** Null if the request may leave the device, with the login. */
    private fun refuse(origin: String): WebResourceResponse? = try {
        Server.check(context, origin)
        null
    } catch (_: Server.OtherServer) {
        answer(502, "Bad Gateway", "Another server answers at this address. If yours was set up anew, choose it again.")
    } catch (_: IOException) {
        answer(504, "Gateway Timeout", "The server does not answer.")
    }

    private fun answer(status: Int, reason: String, detail: String) = WebResourceResponse(
        "application/json",
        "utf-8",
        status,
        reason,
        mapOf("Cache-Control" to "no-store"),
        JSONObject().put("detail", detail).toString().byteInputStream(),
    )

    companion object {
        fun isForServer(path: String) =
            path.startsWith("/v1/") || path.startsWith("/auth/") || path == "/health"
    }
}
