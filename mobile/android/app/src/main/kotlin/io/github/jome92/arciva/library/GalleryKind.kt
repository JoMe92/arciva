package io.github.jome92.arciva.library

/** The kind of a photo, as far as its album tells it. The server looks at the photo itself. */
object GalleryKind {
    const val SCREENSHOT = "screenshot"
    const val RECEIVED = "received"

    // As Android and the makers of phones call them.
    private val SCREENSHOTS = setOf("screenshots", "screenrecorder", "screenrecordings", "screen recordings", "screen recorder", "screenrecords")
    private val NAMES = listOf("Screenshot_", "Screenshot ", "Bildschirmfoto", "Screen_Recording_", "Screenrecorder-", "screen-20")
    private val MESSENGERS = listOf("whatsapp", "telegram", "signal", "threema")

    /** From the name of the file alone. */
    fun of(name: String): String? = if (NAMES.any { name.startsWith(it, ignoreCase = true) }) SCREENSHOT else null

    /** Null if the album does not say it. */
    fun of(folder: String?, album: String): String? {
        val parts = (folder.orEmpty().split('/') + album).map(String::lowercase)
        return when {
            parts.any(SCREENSHOTS::contains) -> SCREENSHOT
            // What somebody has taken with the messenger itself has a folder of its own there.
            parts.any { part -> MESSENGERS.any(part::startsWith) } -> RECEIVED
            parts.first() == "download" -> RECEIVED
            else -> null
        }
    }
}
