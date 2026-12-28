package io.github.jome92.arciva

import java.net.URI
import java.net.URISyntaxException

/** What a user types as the address of a server. */
object ServerAddress {
    private val LOCAL_NAMES = listOf(".local", ".lan", ".home", ".internal", ".home.arpa", ".fritz.box")

    /**
     * The origins to try, the best first. HTTP only if the user typed it or if the server is in
     * the home network: elsewhere somebody could pretend to be the server and get the password.
     */
    fun candidates(input: String): List<String> {
        val address = input.trim()
        if (address.contains("://")) return listOfNotNull(origin(address))
        val https = origin("https://$address") ?: return emptyList()
        val http = origin("http://$address")
        return if (http != null && isLocal(URI(http).host)) listOf(https, http) else listOf(https)
    }

    /**
     * Whether a request without a server is for the app itself: for a file of the interface, or for
     * something that the page has made, such as `blob:`. `origin` is null if the address is odd.
     * `page` is where this window shows the interface. For a moment after the user has left a server,
     * that is still its address, and the page may load more of its files. They come from the app.
     */
    fun staysHere(scheme: String?, origin: String?, path: String, page: String? = Server.NONE) =
        if (scheme?.lowercase() in setOf("http", "https", "ws", "wss", "ftp")) origin != null && origin == page && !ServerRequests.isForServer(path) else true

    /** Scheme, host and port, written the way the browser writes them. Null if it is no web address. */
    fun origin(url: String): String? {
        val uri = try {
            URI(url)
        } catch (_: URISyntaxException) {
            return null
        }
        val scheme = uri.scheme?.lowercase()
        val host = uri.host?.lowercase()
        if (host == null || uri.userInfo != null || (scheme != "http" && scheme != "https")) return null
        val usual = if (scheme == "https") 443 else 80
        val port = if (uri.port == -1 || uri.port == usual) "" else ":${uri.port}"
        return "$scheme://$host$port"
    }

    fun isLocal(host: String): Boolean {
        if (host.startsWith("[")) return Regex("^\\[(::1]|f[cd]|fe[89ab])").containsMatchIn(host)
        val parts = host.split(".").map { it.toIntOrNull() }
        if (parts.size == 4 && parts.all { it != null && it in 0..255 }) {
            val (first, second) = parts.map { it!! }
            return first == 10 || first == 127 ||
                (first == 172 && second in 16..31) ||
                (first == 192 && second == 168) ||
                // Used by private networks such as Tailscale.
                (first == 100 && second in 64..127)
        }
        return '.' !in host || LOCAL_NAMES.any(host::endsWith)
    }
}
