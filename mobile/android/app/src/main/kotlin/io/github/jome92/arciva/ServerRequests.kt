package io.github.jome92.arciva

import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebViewClient
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.offline.OfflineServer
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
        // Capacitor would answer these with files of the phone, which the interface never asks for.
        if (path.startsWith("/_capacitor_")) return answer(404, "Not Found", "There is nothing at this address.")
        val origin = Server.saved(context)
        // Photos of the phone and the login are only for the interface and its server.
        if (origin == null || ServerAddress.origin("${request.url.scheme}://${request.url.encodedAuthority}") != origin) {
            return super.shouldInterceptRequest(view, request)?.also(::restrict)
        }
        return when {
            // Films are played in parts, and downloads are not for the interface.
            isForServer(path) && (request.method != "GET" || request.isForMainFrame || request.requestHeaders.keys.any { it.equals("Range", ignoreCase = true) }) -> refuse(origin)
            isForServer(path) -> request.url.encodedQuery.let { query ->
                val keptFirst = request.requestHeaders.any { it.key.equals(OfflineServer.KEPT, ignoreCase = true) }
                Offline.server?.answer(request.url.encodedPath + if (query == null) "" else "?$query", keptFirst)?.let(::response)
            } ?: refuse(origin)
            path.startsWith(PhonePictures.PATH) -> pictures.answer(request.url)
            else -> super.shouldInterceptRequest(view, request)?.also(::restrict)
        }
    }

    /**
     * Forbids scripts in the page itself, in case somebody smuggles in HTML. The page cannot say
     * so on its own: an old WebView gets the bridge to the app as such a script.
     */
    private fun restrict(answer: WebResourceResponse) {
        if (answer.mimeType != "text/html") return
        val page = answer.data?.use { it.readBytes() } ?: return
        answer.data = page.inputStream()
        if (BRIDGE in page.decodeToString()) return
        answer.responseHeaders = answer.responseHeaders.orEmpty() + ("Content-Security-Policy" to SCRIPTS)
    }

    private fun response(answer: OfflineServer.Answer) = WebResourceResponse(
        answer.type.substringBefore(';').trim(),
        if ("json" in answer.type) "utf-8" else null,
        answer.status,
        // The WebView wants some text, and shows it nowhere.
        if (answer.status == 200) "OK" else "Error",
        answer.headers,
        answer.content,
    )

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
        /** Only in a page that got the bridge as a script. */
        private const val BRIDGE = "WEBVIEW_SERVER_URL"
        private const val SCRIPTS = "script-src 'self' 'wasm-unsafe-eval'"

        fun isForServer(path: String) =
            path.startsWith("/v1/") || path.startsWith("/auth/") || path == "/health"
    }
}
