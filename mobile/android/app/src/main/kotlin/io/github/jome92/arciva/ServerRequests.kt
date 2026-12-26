package io.github.jome92.arciva

import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebViewClient
import io.github.jome92.arciva.data.Choice
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.library.LibraryPictures
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.offline.OfflineServer
import io.github.jome92.arciva.phone.PhonePictures
import io.github.jome92.arciva.share.SharedPhotos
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
    private val shared = SharedPhotos(context)
    private val library = LibraryPictures(context)

    /** Runs on a thread of its own, so waiting for the network is fine. */
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val path = request.url.path.orEmpty()
        // Capacitor would answer these with files of the phone, which the interface never asks for.
        if (path.startsWith("/_capacitor_")) return answer(404, "Not Found", "There is nothing at this address.")
        val origin = Server.saved(context)
        // Photos of the phone and the login are only for the interface and its server.
        val asked = ServerAddress.origin("${request.url.scheme}://${request.url.encodedAuthority}")
        // The library also works without a server.
        if (path.startsWith(LibraryPictures.PATH) && asked == (origin ?: Server.NONE)) return library.answer(request.url)
        if (origin == null || asked != origin) {
            return super.shouldInterceptRequest(view, request)
        }
        return when {
            // Films are played in parts, and downloads are not for the interface.
            isForServer(path) && (request.method != "GET" || request.isForMainFrame || request.requestHeaders.keys.any { it.equals("Range", ignoreCase = true) }) -> refuse(origin)
            isForServer(path) -> request.url.encodedQuery.let { query ->
                val keptFirst = request.requestHeaders.any { it.key.equals(OfflineServer.KEPT, ignoreCase = true) }
                Offline.server?.answer(request.url.encodedPath + if (query == null) "" else "?$query", keptFirst)?.let(::response)
            } ?: refuse(origin)
            path.startsWith(SharedPhotos.PATH) -> shared.answer(path)
            path.startsWith(PhonePictures.PATH) -> pictures.answer(request.url)
            else -> super.shouldInterceptRequest(view, request)
        }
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
        val data = PhoneData.of(context).status()
        if (data.network.metered && data.choice == Choice.NOTHING) {
            answer(504, "Gateway Timeout", "Arciva may not use mobile data.")
        } else {
            Server.check(context, origin)
            null
        }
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
