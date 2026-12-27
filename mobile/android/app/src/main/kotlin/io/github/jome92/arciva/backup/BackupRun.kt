package io.github.jome92.arciva.backup

import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.SentPhoto

/** What the backup remembers for one server and account. */
interface BackupMemory : SentLog, Projects {
    fun entries(): Map<String, Entry>

    /** Files for which this phone began the upload, with their photos on the server. */
    fun sentByPhone(): List<SentFile>

    /** Whether the server knows which photos from before came from this phone. */
    var marked: Boolean

    /** The same for files that were on the server before this phone looked. */
    var seen: Boolean
}

class SentFile(val key: String, val version: String, val photo: SentPhoto)

/** One run of the backup. Knows nothing of Android. */
class BackupRun(
    private val api: ArcivaApi,
    private val memory: BackupMemory,
    /** Asked again after each round, as photos may have been taken in the meantime. */
    private val queue: () -> List<Queued>,
    /** Only files that may be sent on a metered network. The others need one that is not. */
    private val mobile: Boolean,
    private val metered: () -> Boolean,
    /** Bytes that may still be sent on the present network. Null without a limit. */
    private val left: () -> Long? = { null },
    private val stopped: () -> Boolean = { false },
    private val library: PhoneLibrary? = null,
    private val onFinished: (file: Queued, reason: String?) -> Unit = { _, _ -> },
    private val onProgress: (file: SourceFile, sent: Long, number: Int, of: Int) -> Unit = { _, _, _, _ -> },
) {
    /** Android ends the work as well, but a moment later. */
    private fun mustStop() = stopped() || (!mobile && metered()) || left() == 0L

    /** Returns whether nothing is left that this run may send. */
    fun run(): Boolean {
        val rounds = mutableMapOf<String, Int>()
        while (true) {
            val entries = memory.entries()
            // Asked again in each round, as an upload takes its photo out of it.
            val missing = library?.checksums(all = false)?.values?.toSet().orEmpty()
            val room = left()
            val waiting = queue().filter { file ->
                // A file that does not fit into the month waits for a network that costs nothing.
                (room == null || file.size < room) && (file.mobileData || !mobile) && BackupQueue.isWaiting(file, entries[file.key], memory, missing) &&
                    // Nobody pays for a file that is sent again and again because of an error.
                    (rounds["${file.key} ${file.version}"] ?: 0) < ROUNDS
            }
            if (waiting.isEmpty()) return true
            if (mustStop()) return false
            waiting.forEach { rounds.merge("${it.key} ${it.version}", 1, Int::plus) }
            prepareProjects(waiting)
            val queued = waiting.associateBy(SourceFile::key)
            var number = 0
            var last: String? = null
            val sender = Sender(
                api, memory, ::mustStop, memory, library,
                wasLinked = { file ->
                    entries[file.key]?.run { state == Entry.DONE && version == file.version && project != null && project == file.project } == true
                },
                onFinished = { file, reason -> queued[file.key]?.let { onFinished(it, reason) } },
                // The files before it may have used up the month.
                fits = { file -> left()?.let { file.size < it } ?: true },
            ) { file, sent ->
                if (file.key != last) {
                    last = file.key
                    number++
                }
                onProgress(file, sent, number, waiting.size)
            }
            if (!sender.send(waiting.asSequence())) return false
        }
    }

    /** Each project is created once. If the server does not know it later, the user has deleted it. */
    private fun prepareProjects(files: List<Queued>) {
        for ((project, title) in files.map { it.project to it.title }.distinct()) {
            if (project == null || memory.isMade(project) || memory.isGone(project)) continue
            val there = if (title == null) {
                api.hasProject(project)
            } else {
                try {
                    api.createProject(project, title)
                    true
                } catch (error: ApiError) {
                    // Such as a project of another account, after the rules have moved to this one.
                    if (error.status !in REFUSED) throw error
                    false
                }
            }
            if (there) memory.keepMade(project) else memory.keepGone(project)
        }
    }

    companion object {
        private const val ROUNDS = 3
        private val REFUSED = setOf(400, 404, 409, 422)
        private const val AT_ONCE = 1_000

        /**
         * These projects may belong to another account. As if they had been made already, nobody
         * creates them with a name from there. If this account does not have one, its photos go into
         * the library of this account, and the rule asks for a project.
         */
        fun doubt(memory: BackupMemory, projects: Set<String>) = projects.forEach(memory::keepMade)

        /**
         * Tells the server once which photos from before came from this phone. An older server
         * cannot keep it and is asked again in the next run.
         */
        fun mark(api: ArcivaApi, memory: BackupMemory, photos: List<GalleryFile>) {
            if (memory.marked && memory.seen) return
            try {
                val features = api.features()
                val here = photos.filter { it.origin == FileOrigin.GALLERY }.associate { it.key to it.version }
                if (!memory.marked && PHOTO_SOURCE in features) {
                    memory.sentByPhone().filter { here[it.key] == it.version }.map(SentFile::photo)
                        .chunked(AT_ONCE).forEach(api::markFromPhone)
                    memory.marked = true
                }
                // Those that come later are told by the `Sender`.
                if (!memory.seen && Sender.UPLOAD_SOURCES in features) {
                    memory.entries().filter { (key, entry) -> entry.state == Entry.DONE && here[key] == entry.version }
                        .values.mapNotNull(Entry::sha256).distinct().chunked(AT_ONCE).forEach(api::markSeen)
                    memory.seen = true
                }
            } catch (error: ApiError) {
                // The photos are more important than where they come from.
                if (error.status == 401) throw error
            }
        }

        private const val PHOTO_SOURCE = "photo-source"
    }
}
