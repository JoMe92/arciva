package io.github.jome92.arciva.backup

import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.KnownFile
import io.github.jome92.arciva.OpenUpload
import io.github.jome92.arciva.UnreadableFile
import io.github.jome92.arciva.readFile
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest

/**
 * Where a file came from. `CARD` is a memory card or drive of a camera, and `FOLDER` any other folder
 * that the user has chosen, which a phone can have filled. `SAVED` are pictures that Arciva itself put
 * into the gallery.
 */
enum class FileOrigin { GALLERY, CARD, FOLDER, SHARED, PICKED, SAVED }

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

    /** The rule of the backup that sends it. Without one, somebody has asked for this file. */
    val rule: String? get() = null

    val origin: FileOrigin

    /** The user wants it there, whatever has happened to it on the server. */
    val asked: Boolean get() = rule == null && project != null

    /** About the size. The file itself says it exactly. */
    val size: Long

    fun open(): InputStream
}

data class Checksum(val sha256: String, val size: Long) {
    companion object {
        /** Reads the whole file. `check` is called before each part, and can end it with an error. */
        fun of(file: SourceFile, check: () -> Unit = {}): Checksum {
            val digest = MessageDigest.getInstance("SHA-256")
            var size = 0L
            readFile {
                file.open().use { stream ->
                    val buffer = ByteArray(ArcivaApi.BUFFER)
                    while (true) {
                        check()
                        val length = stream.read(buffer)
                        if (length < 0) break
                        digest.update(buffer, 0, length)
                        size += length
                    }
                }
            }
            return Checksum(digest.digest().joinToString("") { "%02x".format(it) }, size)
        }
    }
}

/** What this device knows about its files, so that nothing is read or sent twice. */
interface SentLog {
    fun checksum(file: SourceFile): Checksum?
    fun keepChecksum(file: SourceFile, checksum: Checksum)
    fun upload(file: SourceFile): OpenUpload?
    fun keepUpload(file: SourceFile, upload: OpenUpload)

    /** The server has the file, or the user has deleted it there. `project` is where it was put. */
    fun finish(file: SourceFile, project: String?)
    fun fail(file: SourceFile, reason: String, tooLarge: Boolean)
}

/** Brings files to the server that it does not know yet. */
class Sender(
    private val api: ArcivaApi,
    private val log: SentLog,
    private val stopped: () -> Boolean = { false },
    /** Needed for files of rules. */
    private val projects: Projects? = null,
    private val library: PhoneLibrary? = null,
    /** It was in its project before. If it is not there any more, somebody has taken it out. */
    private val wasLinked: (file: SourceFile) -> Boolean = { false },
    /** The server has the file, or the reason why it does not get it. */
    private val onFinished: (file: SourceFile, reason: String?) -> Unit = { _, _ -> },
    /** Whether there is still room for this file. Otherwise it is left for another run. */
    private val fits: (file: SourceFile) -> Boolean = { true },
    private val onProgress: (file: SourceFile, sent: Long) -> Unit = { _, _ -> },
) {
    private class Stopped : Exception()

    private val features by lazy { api.features() }
    private val takesIds get() = PhoneLibrary.PHONE_IDS in features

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
                saySeen(checksums.filter { (file, checksum) ->
                    file.origin == FileOrigin.GALLERY && states[checksum.sha256]?.state in THERE
                }.map { it.second.sha256 })
                for ((file, checksum) in checksums) {
                    states[checksum.sha256]?.takeIf { it.state != ArcivaApi.NEW }?.let { library?.follow(file, checksum.sha256, it) }
                }
                val (there, others) = checksums.partition { (file, checksum) ->
                    file.rule != null && states[checksum.sha256]?.state == ArcivaApi.PRESENT
                }
                // Quick, so these do not wait for the large files.
                val (linked, open) = there.partition { wasLinked(it.first) }
                linked.forEach { (file) -> finish(file, file.project) }
                link(open.map { (file, checksum) -> file to states[checksum.sha256]!!.assetId })
                val sent = mutableSetOf<String>()
                for ((file, checksum) in others) {
                    checkStopped()
                    when {
                        // An import that somebody has asked for.
                        file.asked -> if (fits(file)) attempt(file) { upload(file, checksum) }
                        // The others are there, or the user has deleted them on purpose.
                        states[checksum.sha256]?.state != ArcivaApi.NEW -> finish(file, target(file))
                        !fits(file) -> Unit
                        // The same photo in two albums.
                        file.rule != null && checksum.sha256 in sent -> attempt(file) { lookAgain(file, checksum) }
                        else -> attempt(file) {
                            upload(file, checksum)
                            sent += checksum.sha256
                        }
                    }
                }
            }
            return true
        } catch (_: Stopped) {
            return false
        }
    }

    /** Another app or an earlier installation has sent them, and the server may not know from where. */
    private fun saySeen(checksums: List<String>) {
        if (checksums.isEmpty() || UPLOAD_SOURCES !in features) return
        try {
            api.markSeen(checksums.distinct())
        } catch (error: ApiError) {
            // The photos are more important than where they come from.
            if (error.status == 401) throw error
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
        fail(file, error.message.orEmpty(), tooLarge = error.status == 413)
        null
    }

    private fun finish(file: SourceFile, project: String?) {
        log.finish(file, project)
        onFinished(file, null)
    }

    private fun fail(file: SourceFile, reason: String, tooLarge: Boolean = false) {
        log.fail(file, reason, tooLarge)
        onFinished(file, reason)
    }

    private fun checksum(file: SourceFile): Checksum {
        val checksum = log.checksum(file) ?: Checksum.of(file, ::checkStopped).also { log.keepChecksum(file, it) }
        library?.keepChecksum(file, checksum.sha256)
        return checksum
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
            // Somebody else has brought it since the question. It may be in the trash already,
            // and to complete it would bring it back.
            if (upload.known && !file.asked) return lookAgain(file, checksum)
            log.keepUpload(file, upload)
            received = ArcivaApi.Received(0, upload.known)
        }
        // After a break, the answer that would say so is lost.
        var known = received.complete
        if (!received.complete) {
            try {
                known = sendRest(file, upload, received.bytes, checksum.size)
            } catch (error: ApiError) {
                if (error.status != 409) throw error
                // The server was still busy with what arrived before a break. The next run asks it
                // again how much it has. The file has no fault.
                throw IOException(error)
            }
        }
        // To complete it would take the photo out of the trash.
        if (known && !file.asked) {
            val now = api.check(listOf(checksum.sha256))[checksum.sha256]
            if (now?.state in REMOVED) {
                library?.follow(file, checksum.sha256, now!!)
                return finish(file, target(file))
            }
        }
        // Only now it is certain which ID the photo has.
        val asset = api.complete(upload, known)
        if (asset != null) library?.follow(file, checksum.sha256, KnownFile(ArcivaApi.PRESENT, asset))
        finish(file, upload.project)
    }

    /** The project for a file. Null as well if the one of its rule was deleted. */
    private fun target(file: SourceFile) =
        file.project?.takeUnless { file.rule != null && projects?.isGone(it) == true }

    /**
     * What the AI may see depends on it. Without a word, the server takes the file for one of an
     * older app, which could be from the gallery. An older server refuses the other two values.
     */
    private fun sourceOf(file: SourceFile) = when (file.origin) {
        FileOrigin.GALLERY -> "phone"
        FileOrigin.CARD -> "not-phone"
        // Exports of any photo, what other apps have shared, and what was chosen on this phone. That
        // can be a screenshot just as well.
        FileOrigin.FOLDER, FileOrigin.PICKED, FileOrigin.SAVED, FileOrigin.SHARED -> "unknown"
    }.takeIf { it == "phone" || UPLOAD_SOURCES in features }

    private fun begin(file: SourceFile, checksum: Checksum): OpenUpload {
        val source = sourceOf(file)
        fun begin(project: String?): OpenUpload {
            val wish = library?.wish(file, checksum.sha256, project)?.takeIf { takesIds }
            return api.begin(file.name, file.type, file.folder, checksum.size, checksum.sha256, project, source, wish)
        }
        val project = target(file)
        return try {
            begin(project)
        } catch (error: ApiError) {
            if (error.status != 404 || project == null) throw error
            // Somebody has deleted the project. The photo is safe in the library.
            if (file.rule != null) projects?.keepGone(project)
            begin(null)
        }
    }

    /** For a file that arrived while this run was busy with others. */
    private fun lookAgain(file: SourceFile, checksum: Checksum) {
        val now = api.check(listOf(checksum.sha256))[checksum.sha256]
        if (now != null && now.state != ArcivaApi.NEW) library?.follow(file, checksum.sha256, now)
        when (now?.state) {
            ArcivaApi.PRESENT -> link(listOf(file to now.assetId))
            ArcivaApi.TRASHED, ArcivaApi.DELETED -> finish(file, target(file))
            // Its upload has only begun. The next run knows more.
            else -> throw IOException("The file is sent by another device.")
        }
    }

    /** Puts photos that the server has into the projects of their rules, without their bytes. */
    private fun link(files: List<Pair<SourceFile, String?>>) {
        for ((project, photos) in files.groupBy { target(it.first) }) {
            checkStopped()
            if (project == null) {
                photos.forEach { finish(it.first, null) }
                continue
            }
            try {
                link(project, photos)
            } catch (error: ApiError) {
                if (error.status !in FAULT_OF_THE_FILE + 404) throw error
                // One of them is the reason.
                for (photo in photos) attempt(photo.first) { link(project, listOf(photo)) }
            }
        }
    }

    private fun link(project: String, photos: List<Pair<SourceFile, String?>>) {
        val put = try {
            api.link(project, photos.mapNotNull { it.second }.distinct())
            project
        } catch (error: ApiError) {
            if (error.status != 404) throw error
            if (api.hasProject(project)) {
                if (photos.size > 1) throw error
                // The photo was deleted since the question.
                project
            } else {
                projects?.keepGone(project)
                null
            }
        }
        photos.forEach { finish(it.first, put) }
    }

    private fun sendRest(file: SourceFile, upload: OpenUpload, offset: Long, size: Long): Boolean =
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
        const val UPLOAD_SOURCES = "upload-sources"
        private const val MAX_FILES = 50
        private const val MAX_BYTES = 500L * 1024 * 1024

        /** Too large, of an unknown kind, or changed while it was sent. */
        private val FAULT_OF_THE_FILE = setOf(400, 409, 413, 415, 422)

        /** The user does not want the photo. */
        private val REMOVED = setOf(ArcivaApi.TRASHED, ArcivaApi.DELETED)

        /** A photo in the trash can come back. */
        private val THERE = setOf(ArcivaApi.PRESENT, ArcivaApi.TRASHED)
    }
}
