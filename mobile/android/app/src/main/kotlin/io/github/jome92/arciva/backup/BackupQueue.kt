package io.github.jome92.arciva.backup

import java.util.Locale

/** A file in the gallery of the phone. */
interface GalleryFile : SourceFile {
    val albumId: String
    val isCamera: Boolean

    /** When it came to the phone, in milliseconds. A picture received today can be years old. */
    val added: Long
}

/**
 * Photos of a card that were copied to the phone, and the project they belong to. `isCard` is false if
 * the photos can be of a phone, and for copies of earlier versions, which did not note it.
 */
class ImportFolder(
    val path: String,
    val account: String,
    val project: String?,
    val title: String?,
    val isCard: Boolean = false,
) {
    /** Not a copy from the time without a server, whether or not an account has its library now. */
    val isForServer get() = account != RuleOwners.PHONE && account != NOBODY

    companion object {
        /** Has the copies whose library an account has taken over. No login is called like this. */
        const val NOBODY = "?"
    }
}

/** A file of this phone, and what should happen with it. */
class Queued(
    val file: SourceFile,
    override val rule: String?,
    override val project: String?,
    /** The name of the project, in case the server does not know it yet. */
    val title: String?,
    /** Whether it may be sent on a metered network. */
    val mobileData: Boolean,
    override val asked: Boolean,
    override val origin: FileOrigin = file.origin,
) : SourceFile by file

/** Finds out which files the backup should send, and where they belong. */
class BackupQueue(
    val files: List<Queued>,
    /** For each rule, how many photos came to the phone too early for it. */
    val leftOut: Map<String, Int>,
    /** Photos that no rule covers. */
    val uncovered: Int,
) {
    companion object {
        /** Here is what was copied from memory cards. */
        const val IMPORTS = "DCIM/Arciva"

        /** And here those that Android does not accept there, see `PhonePlace`. */
        const val IMPORTS_BESIDES = "Documents/Arciva"

        /** The folder for such files of an import. */
        fun besides(folder: String) = IMPORTS_BESIDES + folder.removePrefix(IMPORTS)

        /**
         * Photos of one import have one folder for all others, wherever Android wants them. The
         * server finds the RAW file and the JPEG of a photo by it, and the backup the project.
         */
        fun folderOf(path: String) =
            if (path.isIn(IMPORTS_BESIDES)) IMPORTS + path.removePrefix(IMPORTS_BESIDES) else path

        /**
         * Here `FilesPlugin` saves exports and originals. They can be of any camera. Before
         * Android 10, only the name of the last folder is known.
         */
        private val SAVED = listOf("Pictures/Arciva", "Movies/Arciva", "Arciva")

        /** `importsMobile` says whether copies of cards may be sent on a metered network. */
        fun of(
            photos: List<GalleryFile>,
            rules: List<Rule>,
            imports: List<ImportFolder> = emptyList(),
            importsMobile: Boolean = false,
            picked: List<Queued> = emptyList(),
            /** Whether the user has taken a photo out of a project. Then no rule puts it back. */
            isOut: (GalleryFile, String) -> Boolean = { _, _ -> false },
        ): BackupQueue {
            val leftOut = mutableMapOf<String, Int>()
            var uncovered = 0
            val files = photos.mapNotNull { photo ->
                // Somebody has asked for the import of a card. That counts more than a rule.
                val copied = importOf(photo.folder, imports)
                if (copied != null) {
                    val inside = photo.folder?.removePrefix(copied.path)
                    return@mapNotNull Queued(
                        photo, null, copied.project, copied.title, importsMobile, asked = copied.project != null,
                        origin = if (copied.isCard && !isOfPhone(inside)) FileOrigin.CARD else FileOrigin.FOLDER,
                    )
                }
                val rule = BackupRules.of(rules, photo.albumId, photo.isCamera)
                when {
                    rule == null -> {
                        uncovered++
                        null
                    }
                    rule.leavesOut(photo.added) -> {
                        leftOut.merge(rule.id, 1, Int::plus)
                        null
                    }
                    else -> {
                        val project = rule.project?.takeUnless { isOut(photo, it) }
                        Queued(photo, rule.id, project, rule.title.takeIf { project != null }, rule.mobileData, asked = false)
                    }
                }
            }
            return BackupQueue(files + picked, leftOut, uncovered)
        }

        fun importOf(folder: String?, imports: List<ImportFolder>) =
            folder?.let { imports.firstOrNull { import -> it.isIn(import.path) } }

        /** Phones also save into these folders on a memory card. Cameras have other names there. */
        fun isOfPhone(folder: String?) =
            folder.orEmpty().split('/').any { it.lowercase(Locale.ROOT) in OF_PHONE }

        private val OF_PHONE = setOf("camera", "screenshots")

        fun originOf(folder: String?) = when {
            folder == null -> FileOrigin.GALLERY
            // Only its import knows more, see `of`.
            folder.isIn(IMPORTS) -> FileOrigin.FOLDER
            SAVED.any { folder.isIn(it) } -> FileOrigin.SAVED
            else -> FileOrigin.GALLERY
        }

        private fun String.isIn(path: String) = this == path || startsWith("$path/")

        fun isCamera(folder: String?, album: String) =
            folder == "DCIM/Camera" || (folder == album && album == "Camera")

        /**
         * Whether something is left to do: the file was not sent, or its rule names another project
         * since then. A file that failed waits until the user tries it again.
         *
         * `missing` are checksums that the server does not have according to the library. If it had
         * such a file before, it has lost it, for example with a drive, and gets it again.
         */
        fun isWaiting(file: Queued, entry: Entry?, projects: Projects, missing: Set<String> = emptySet()): Boolean {
            if (entry == null || entry.version != file.version || entry.state == Entry.OPEN) return true
            // Without a rule, somebody has asked for this file once, which would undo a later deletion.
            if (entry.state == Entry.FAILED || file.rule == null) return false
            if (entry.sha256 in missing) return true
            val project = file.project?.takeUnless(projects::isGone)
            return project != null && entry.project != project
        }
    }
}

/** What the phone remembers of a file, for one server and account. */
class Entry(
    val version: String,
    val state: String,
    val reason: String? = null,
    /** Where the file was put. */
    val project: String? = null,
    /** In milliseconds. 0 if an older version of the app has sent it. */
    val doneAt: Long = 0,
    /** Over the limit of the server. */
    val tooLarge: Boolean = false,
    val sha256: String? = null,
) {
    companion object {
        const val OPEN = "open"
        const val DONE = "done"
        const val FAILED = "failed"
    }
}

/** What one server has said about the projects of one account. */
interface Projects {
    /** The server has it, or had it. It is never created twice, or a deleted one would come back. */
    fun isMade(project: String): Boolean
    fun keepMade(project: String)

    /** The user has deleted it. */
    fun isGone(project: String): Boolean
    fun keepGone(project: String)
}
