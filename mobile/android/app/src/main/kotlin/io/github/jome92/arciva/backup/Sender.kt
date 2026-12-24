package io.github.jome92.arciva.backup

import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.OpenUpload
import io.github.jome92.arciva.UnreadableFile
import io.github.jome92.arciva.readFile
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest

/** A file of this device, wherever it is. */
interface SourceFile {
    /** Names the file on this device. */
    val key: String

    /** Changes with the content of the file. */
    val version: String
    val name: String
    val type: String
    val folder: String?

    /** The project that the user has chosen for it. */
    val project: String? get() = null

    /** About the size. The file itself says it exactly. */
    val size: Long

    fun open(): InputStream
}

data class Checksum(val sha256: String, val size: Long)

/** What this device knows about its files, so that nothing is read or sent twice. */
interface SentLog {
    fun checksum(file: SourceFile): Checksum?
    fun keepChecksum(file: SourceFile, checksum: Checksum)
    fun upload(file: SourceFile): OpenUpload?
    fun keepUpload(file: SourceFile, upload: OpenUpload)

    /** The server has the file, or the user has deleted it there. */
    fun finish(file: SourceFile)
    fun fail(file: SourceFile, reason: String)
}

/** Brings files to the server that it does not know yet. */
class Sender(
    private val api: ArcivaApi,
    private val log: SentLog,
    private val stopped: () -> Boolean = { false },
    /** The server has the file, or the reason why it does not get it. */
    private val onFinished: (file: SourceFile, reason: String?) -> Unit = { _, _ -> },
    private val onProgress: (file: SourceFile, sent: Long) -> Unit = { _, _ -> },
) {
    private class Stopped : Exception()

    /**
     * Returns whether all files were looked at. Throws if the connection breaks or if nobody is
     * logged in. The next call goes on from there.
     */
    fun send(files: Sequence<SourceFile>): Boolean {
        try {
            for (batch in batches(files)) {
                val checksums = batch.mapNotNull { file -> attempt(file) { checksum(file) }?.let { file to it } }
                if (checksums.isEmpty()) continue
                val states = api.check(checksums.map { it.second.sha256 }.distinct())
                for ((file, checksum) in checksums) {
                    checkStopped()
                    // Only new files. The others are there, or the user has deleted them on purpose.
                    // For a project, it is an import that somebody has asked for.
                    if (states[checksum.sha256] == "new" || file.project != null) {
                        attempt(file) { upload(file, checksum) }
                    } else {
                        finish(file)
                    }
                }
            }
            return true
        } catch (_: Stopped) {
            return false
        }
    }

    /** Large files are not all read before the first one is sent. */
    private fun batches(files: Sequence<SourceFile>) = sequence {
        var batch = mutableListOf<SourceFile>()
        var bytes = 0L
        for (file in files) {
            batch += file
            bytes += file.size
            if (batch.size >= MAX_FILES || bytes >= MAX_BYTES) {
                yield(batch)
                batch = mutableListOf()
                bytes = 0
            }
        }
        if (batch.isNotEmpty()) yield(batch)
    }

    /** What is wrong with one file does not stop the others. */
    private fun <T> attempt(file: SourceFile, action: () -> T): T? = try {
        action()
    } catch (error: UnreadableFile) {
        fail(file, "The file cannot be read.")
        null
    } catch (error: ApiError) {
        if (error.status !in FAULT_OF_THE_FILE) throw error
        fail(file, error.message.orEmpty())
        null
    }

    private fun finish(file: SourceFile) {
        log.finish(file)
        onFinished(file, null)
    }

    private fun fail(file: SourceFile, reason: String) {
        log.fail(file, reason)
        onFinished(file, reason)
    }

    private fun checksum(file: SourceFile): Checksum = log.checksum(file) ?: run {
        val digest = MessageDigest.getInstance("SHA-256")
        var size = 0L
        readFile {
            file.open().use { stream ->
                val buffer = ByteArray(ArcivaApi.BUFFER)
                while (true) {
                    checkStopped()
                    val length = stream.read(buffer)
                    if (length < 0) break
                    digest.update(buffer, 0, length)
                    size += length
                }
            }
        }
        val sha256 = digest.digest().joinToString("") { "%02x".format(it) }
        Checksum(sha256, size).also { log.keepChecksum(file, it) }
    }

    private fun upload(file: SourceFile, checksum: Checksum) {
        var upload = log.upload(file)
        var received = ArcivaApi.Received(0, false)
        if (upload != null) {
            try {
                received = api.received(upload)
            } catch (error: ApiError) {
                // Too old, or it was finished and only the answer got lost.
                if (error.status != 403 && error.status != 404) throw error
                upload = null
            }
        }
        if (upload == null) {
            upload = begin(file, checksum)
            log.keepUpload(file, upload)
            received = ArcivaApi.Received(0, upload.known)
        }
        if (!received.complete) {
            try {
                sendRest(file, upload, received.bytes, checksum.size)
            } catch (error: ApiError) {
                if (error.status != 409) throw error
                // The server was still busy with what arrived before a break. The next run asks it
                // again how much it has. The file has no fault.
                throw IOException(error)
            }
        }
        api.complete(upload)
        finish(file)
    }

    private fun begin(file: SourceFile, checksum: Checksum): OpenUpload {
        fun begin(project: String?) =
            api.begin(file.name, file.type, file.folder, checksum.size, checksum.sha256, project)
        return try {
            begin(file.project)
        } catch (error: ApiError) {
            if (error.status != 404 || file.project == null) throw error
            // Somebody has deleted the project. The photo is safe in the library.
            begin(null)
        }
    }

    private fun sendRest(file: SourceFile, upload: OpenUpload, offset: Long, size: Long) {
        readFile { file.open() }.use { stream ->
            readFile { skip(stream, offset) }
            var sent = offset
            onProgress(file, sent)
            api.send(upload, stream, offset, size) { length ->
                checkStopped()
                sent += length
                onProgress(file, sent)
            }
        }
    }

    private fun skip(stream: InputStream, bytes: Long) {
        var left = bytes
        val buffer = ByteArray(ArcivaApi.BUFFER)
        while (left > 0) {
            // `skip` may do less than asked, also nothing.
            val length = stream.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
            if (length < 0) return
            left -= length
        }
    }

    private fun checkStopped() {
        if (stopped()) throw Stopped()
    }

    companion object {
        private const val MAX_FILES = 50
        private const val MAX_BYTES = 500L * 1024 * 1024

        /** Too large, of an unknown kind, or changed while it was sent. */
        private val FAULT_OF_THE_FILE = setOf(400, 409, 413, 415, 422)
    }
}
