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

    fun isShut(): Boolean {
        val now = clock()
        if (reason == null && askedAt.let { it == null || now - it >= PAUSE_MS }) {
            reason = whyNot()
            askedAt = now
        }
        return reason != null
    }

    /**
     * After a connection broke off, which is how the end of Wi-Fi shows first. Then there is no
     * network at all for a moment, so this looks again for some seconds. `pause` waits for one of
     * them, and is false if the work has to end.
     */
    fun isShutSoon(pause: () -> Boolean): Boolean {
        repeat(LOOKS) {
            reason = reason ?: whyNot()
            if (reason != null) return true
            if (!pause()) return false
        }
        return false
    }

    private companion object {
        const val PAUSE_MS = 1_000
        const val LOOKS = 15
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
