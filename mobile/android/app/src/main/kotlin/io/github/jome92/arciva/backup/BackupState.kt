package io.github.jome92.arciva.backup

enum class Network { NONE, METERED, FREE }

/** How far the backup is with some files. */
class BackupCount(
    val photos: Int,
    val done: Int,
    val waiting: Int,
    val waitingBytes: Long,
    val failed: List<Pair<SourceFile, String>>,
    val tooLarge: List<SourceFile>,
    val lastAt: Long,
    /** The size of the smallest file that waits to be sent. */
    val smallest: Long = 0,
) {
    companion object {
        fun of(files: List<Queued>, entries: Map<String, Entry>, projects: Projects): BackupCount {
            var waiting = 0
            var bytes = 0L
            var lastAt = 0L
            var smallest = Long.MAX_VALUE
            val failed = mutableListOf<Pair<SourceFile, String>>()
            val tooLarge = mutableListOf<SourceFile>()
            for (file in files) {
                val entry = entries[file.key]?.takeIf { it.version == file.version }
                if (entry?.state == Entry.DONE) lastAt = maxOf(lastAt, entry.doneAt)
                if (BackupQueue.isWaiting(file, entry, projects)) {
                    waiting++
                    // What the server has is only put into the project.
                    if (entry?.state != Entry.DONE) bytes += file.size
                    smallest = minOf(smallest, if (entry?.state == Entry.DONE) 0 else file.size)
                } else if (entry?.state == Entry.FAILED) {
                    if (entry.tooLarge) tooLarge += file else failed += file to entry.reason.orEmpty()
                }
            }
            val done = files.size - waiting - failed.size - tooLarge.size
            return BackupCount(files.size, done, waiting, bytes, failed, tooLarge, lastAt, if (waiting == 0) 0 else smallest)
        }
    }
}

/** What decides whether photos can be sent now. */
class Conditions(
    /** The user wants the backup for this server. */
    val connected: Boolean,
    val permitted: Boolean,
    /** How the last run ended. */
    val problem: String?,
    val network: Network,
    /** Bytes that may still be sent with mobile data. Null without a limit. */
    val left: Long? = null,
    /** The user wants nothing to be sent with mobile data. */
    private val isForbidden: Boolean = false,
    /** Of [UncheckedWifi]. */
    private val wifi: String? = null,
) {
    /** Why photos wait, as the interface knows it, or null. */
    fun waitsFor(mobileData: Boolean, waiting: Int, smallest: Long = 0): String? = when {
        !connected -> "not-connected"
        !permitted -> "permission"
        problem in FOR_THE_USER -> problem
        waiting == 0 -> null
        problem == NO_LIBRARY -> problem
        (!mobileData || isForbidden) && network != Network.FREE ->
            if (wifi == UncheckedWifi.NOT_USED) wifi else "wifi"
        network == Network.METERED && left != null && smallest >= left -> "month"
        network == Network.FREE && wifi != null -> wifi
        network == Network.NONE || problem != null -> "server"
        else -> null
    }

    companion object {
        const val NOT_PERMITTED = "not-permitted"
        const val OTHER_ACCOUNT = "other-account"
        const val SIGNED_OUT = "signed-out"
        const val OTHER_SERVER = "other-server"
        const val NO_CONNECTION = "no-connection"
        const val NO_LIBRARY = "no-library"
        private val FOR_THE_USER = setOf(OTHER_ACCOUNT, SIGNED_OUT, OTHER_SERVER)
    }
}
