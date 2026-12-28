package io.github.jome92.arciva.download

import io.github.jome92.arciva.sayWhoAsks
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** Where a file grows until it is complete. Nobody else sees it before. */
interface Part {
    val length: Long

    /** Goes on at the end. With `anew`, what is there is dropped first. */
    @Throws(IOException::class)
    fun write(anew: Boolean, fill: (write: (ByteArray, Int) -> Unit) -> Unit)
}

/** What has to be known to go on with a part. */
interface PartMemory {
    /** The version of the file that the part belongs to. Null if it cannot go on. */
    val version: String?

    /** The size of the whole file. Null if the server has not said it. */
    val total: Long?

    /** Before the first byte is written. `isLost`: there was a part, and it could not be used. */
    fun begin(version: String?, total: Long?, isLost: Boolean)

    /** What is there does not fit any more. */
    fun forget()
}

/** The server gives no such file, and asking again does not change that. */
class Refused(val status: Int) : IOException("The server answered with $status.")

/**
 * Loads a file of the server, and goes on where it was. Never puts two versions together: a part
 * grows only if the server says that it still has the same file. Knows nothing of Android.
 */
class FileLoader(
    private val url: String,
    private val cookies: () -> String?,
    /** Before each question. Throws if another server has the address, which gets no login. */
    private val checkServer: () -> Unit,
    private val mustStop: () -> Boolean,
    private val onProgress: (loaded: Long, total: Long?) -> Unit = { _, _ -> },
) {
    /** Returns whether the file is complete. False if it had to stop, and the rest is still missing. */
    @Throws(IOException::class)
    fun load(part: Part, memory: PartMemory): Boolean {
        val have = part.length
        val version = memory.version
        if (have > 0 && version != null && memory.total == have) return true
        val goesOn = have > 0 && version != null
        if (mustStop()) return false
        checkServer()
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.sayWhoAsks()
            connection.connectTimeout = 15_000
            // The server first looks at all photos of a project.
            connection.readTimeout = 120_000
            connection.instanceFollowRedirects = false
            // Otherwise the size would be missing, and the parts would not fit together.
            connection.setRequestProperty("Accept-Encoding", "identity")
            cookies()?.let { connection.setRequestProperty("Cookie", it) }
            if (goesOn) {
                connection.setRequestProperty("Range", "bytes=$have-")
                connection.setRequestProperty("If-Range", version)
            }
            val status = connection.responseCode
            val range = CONTENT_RANGE.matchEntire(connection.getHeaderField("Content-Range").orEmpty())
            when {
                status == 206 && goesOn -> {
                    val now = connection.getHeaderField("ETag")
                    val (from, total) = range?.destructured ?: throw IOException("Which part is this?")
                    if (from.toLongOrNull() != have || now != null && now != version) {
                        // It has not kept to the question. The next try begins anew.
                        memory.forget()
                        throw IOException("This part does not fit.")
                    }
                    if (memory.total == null || memory.total != total.toLongOrNull()) throw IOException("The size has changed.")
                }
                status == 200 -> {
                    val size = connection.getHeaderField("Content-Length")?.toLongOrNull()?.takeIf { it >= 0 }
                    // A weak one does not promise the same bytes. Without a size, nobody knows the end.
                    val strong = connection.getHeaderField("ETag")?.takeIf { it.startsWith('"') && size != null }
                    part.write(anew = true) {}
                    memory.begin(strong, size, isLost = have > 0)
                }
                // A login page, or a proxy whose server is not there. It may work later.
                status in 300..399 || status >= 500 || status == 408 || status == 429 -> throw IOException("The server answered with $status.")
                status == 416 -> {
                    memory.forget()
                    throw IOException("The file has become shorter.")
                }
                else -> throw Refused(status)
            }
            var loaded = part.length
            val total = memory.total
            var ended = false
            part.write(anew = false) { write ->
                connection.inputStream.use { stream ->
                    val buffer = ByteArray(BUFFER)
                    while (!mustStop()) {
                        val read = stream.read(buffer)
                        if (read < 0) {
                            ended = true
                            break
                        }
                        write(buffer, read)
                        loaded += read
                        onProgress(loaded, total)
                    }
                }
            }
            if (!ended) return false
            if (total != null && loaded != total) throw IOException("The connection has ended too early.")
            return true
        } finally {
            connection.disconnect()
        }
    }

    private companion object {
        const val BUFFER = 128 * 1024
        val CONTENT_RANGE = Regex("""bytes (\d+)-\d+/(\d+)""")
    }
}
