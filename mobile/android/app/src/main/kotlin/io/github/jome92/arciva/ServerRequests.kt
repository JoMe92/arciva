package io.github.jome92.arciva

import android.net.Uri
import android.text.Html
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeWebViewClient
import io.github.jome92.arciva.data.Choice
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.data.Weight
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

    /** Where this window shows the interface. */
    private val page = ServerAddress.origin(bridge.localUrl)
    private val parked = Server.isParked(context)
    private val pictures = PhonePictures(context)
    private val shared = SharedPhotos(context)
    private val library = LibraryPictures(context)

    fun showPreviews(visible: Boolean) = library.showPreviews(visible)

    fun stopPreviews() = library.stopPreviews()

    /** Runs on a thread of its own, so waiting for the network is fine. */
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        if (parked != Server.isParked(context)) return answer(504, "Gateway Timeout", NO_SERVER)
        val path = request.url.path.orEmpty()
        // Capacitor would answer these with files of the phone, which the interface never asks for.
        if (path.startsWith("/_capacitor_")) return answer(404, "Not Found", "There is nothing at this address.")
        val origin = Server.saved(context)
        if (origin == null && Server.isAlone(context) && !WayOut.canClose) return notShown(request, R.string.page_too_old)
        if (!WayOut.isSettled()) return notShown(request, R.string.page_not_closed)
        // Photos of the phone and the login are only for the interface and its server.
        val asked = ServerAddress.origin("${request.url.scheme}://${request.url.encodedAuthority}")
        // A page may outlive its login or a change of server. A region never goes to the network.
        if (path.startsWith(LibraryPictures.REGIONS)) {
            if (asked != (origin ?: Server.NONE) || page != asked || request.method != "GET" || request.isForMainFrame) {
                return answer(404, "Not Found", "There is nothing at this address.")
            }
            return library.answer(request.url)
        }
        // These also work without a server.
        if (asked == (origin ?: Server.NONE)) {
            if (path.startsWith(LibraryPictures.PATH)) return library.answer(request.url)
            if (path.startsWith(SharedPhotos.PATH)) return shared.answer(path)
            if (path.startsWith(PhonePictures.PATH)) return pictures.answer(request.url)
        }
        if (origin == null) {
            // Only what is part of the app. Nobody hears of a phone that is used without a server.
            return if (ServerAddress.staysHere(request.url.scheme, asked, path, page)) super.shouldInterceptRequest(view, request)?.let(::onlyHere) else answer(504, "Gateway Timeout", NO_SERVER)
        }
        if (asked != origin) {
            // Such as the pictures of a map.
            if (isAway(request.url) && PhoneData.of(context).status().let { it.network.metered && it.choice == Choice.NOTHING }) {
                return answer(504, "Gateway Timeout", NOT_ALLOWED)
            }
            return super.shouldInterceptRequest(view, request)
        }
        if (Offline.isLoggingOut(context) && isForAccount(path)) return answer(401, "Unauthorized", "Nobody is logged in.")
        return when {
            // Films are played in parts, and downloads are not for the interface.
            isForServer(path) && (request.method != "GET" || request.isForMainFrame || request.requestHeaders.keys.any { it.equals("Range", ignoreCase = true) }) -> refuse(origin, request)
            isForServer(path) -> request.url.encodedQuery.let { query ->
                val keptFirst = request.requestHeaders.any { it.key.equals(OfflineServer.KEPT, ignoreCase = true) }
                Offline.server?.answer(request.url.encodedPath + if (query == null) "" else "?$query", keptFirst)?.let(::response)
            } ?: refuse(origin, request)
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

    /** Each file says so, because a worker follows the rule of its own file and not that of the page. */
    private fun onlyHere(file: WebResourceResponse) = file.apply {
        responseHeaders = responseHeaders.orEmpty() + ("Content-Security-Policy" to ONLY_HERE)
    }

    /** Instead of the page, because it could not be shown without a way to the network. */
    private fun notShown(request: WebResourceRequest, why: Int): WebResourceResponse {
        val text = context.getString(why)
        if (!request.isForMainFrame) return answer(503, "Service Unavailable", text)
        // Before Android 10, the WebView is part of Chrome. A tap opens the store, as any link that leads away.
        val app = if (why == R.string.page_too_old) WebViewCompat.getCurrentWebViewPackage(context)?.packageName else null
        val update = app?.let {
            "<p><a href='https://play.google.com/store/apps/details?id=$it' style='display:inline-block;padding:.75rem 1.25rem;" +
                "border-radius:.5rem;background:#222;color:#fff;text-decoration:none'>${Html.escapeHtml(context.getString(R.string.page_update))}</a>"
        }.orEmpty()
        val page = "<!doctype html><meta name=viewport content='width=device-width'><title>Arciva</title>" +
            "<body style='font:1.1rem/1.5 sans-serif;margin:4rem 1.5rem'><p>${Html.escapeHtml(text)}</p>$update"
        val headers = mapOf("Cache-Control" to "no-store")
        return onlyHere(WebResourceResponse("text/html", "utf-8", 503, "Service Unavailable", headers, page.byteInputStream()))
    }

    /** Null if the request may leave the device, with the login. */
    private fun refuse(origin: String, request: WebResourceRequest): WebResourceResponse? = try {
        val path = request.url.path.orEmpty()
        val weight = when {
            // The download itself is `MainActivity.download`, which asks. This only brings its name.
            request.isForMainFrame -> Weight.SMALL
            // How large a file is, before the user is asked.
            request.requestHeaders.any { it.key.equals("Range", ignoreCase = true) && it.value == "bytes=0-0" } -> Weight.SMALL
            else -> Weight.of(request.method, path)
        }
        val data = PhoneData.of(context)
        if (!data.lets(weight, path)) {
            answer(504, "Gateway Timeout", if (data.isForbidden) NOT_ALLOWED else ASK_FIRST)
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

    /** Not a file of the app itself. */
    private fun isAway(url: Uri) = url.scheme in setOf("http", "https") && url.host != Uri.parse(Server.NONE).host

    companion object {
        private const val NOT_ALLOWED = "Arciva may not use mobile data."
        private const val NO_SERVER = "Arciva has no server, and sends nothing."

        /** The page may only ask the app itself. This adds to the rules in `build.gradle.kts`, which always hold. */
        private const val ONLY_HERE = "default-src 'self' blob: data:; script-src 'self' blob: 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'"
        private const val ASK_FIRST = "This would use mobile data, and nobody has allowed it."

        /** What needs a login, and not what starts or ends one. */
        private fun isForAccount(path: String) = path.startsWith("/v1/") || path == "/auth/me"

        fun isForServer(path: String) =
            path.startsWith("/v1/") || path.startsWith("/auth/") || path == "/health"
    }
}
