package io.github.jome92.arciva.data

/**
 * Whether work that sends files may go on with the present network. Asked for each part of a file,
 * so it looks only once a second. Once it is shut, it stays shut: the work ends and is planned anew.
 */
class NetworkGate(private val whyNot: () -> String?, private val clock: () -> Long) {
    private var askedAt: Long? = null

    /** Why the work had to stop, as [MobileData.whyNot] says it. */
    var reason: String? = null
        private set

    /** `atOnce` after a connection broke off: that is how the end of Wi-Fi often shows first. */
    fun isShut(atOnce: Boolean = false): Boolean {
        val now = clock()
        if (reason == null && (atOnce || askedAt.let { it == null || now - it >= PAUSE_MS })) {
            reason = whyNot()
            askedAt = now
        }
        return reason != null
    }

    private companion object {
        const val PAUSE_MS = 1_000
    }
}

/** Counts what is sent. A file that broke off can begin again further in front. */
class UploadCounter(private val add: (Long) -> Unit) {
    private var file: String? = null
    private var sent = 0L

    /** `sent` is how much of the file the server has. The first word is only where it goes on. */
    fun note(file: String, sent: Long) {
        if (this.file == file && sent > this.sent) add(sent - this.sent)
        this.file = file
        this.sent = sent
    }
}
