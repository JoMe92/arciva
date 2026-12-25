package io.github.jome92.arciva

import java.net.HttpURLConnection

/**
 * Tells the server that the app asks and not a website, which could have its own name lead to a
 * server at home. Browsers let no page send a name with `Sec-`.
 */
fun HttpURLConnection.sayWhoAsks() = setRequestProperty("Sec-Arciva-Client", "android")
