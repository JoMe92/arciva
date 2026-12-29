package io.github.jome92.arciva.library

import java.time.Instant

/** What the library knows of a photo. The names are those of the columns. */
data class PhotoRow(
    val id: String,
    val state: String,
    val name: String,
    val type: String,
    val size: Long,
    /** As the photo is seen, so after it was turned. */
    val width: Int,
    val height: Int,
    val taken: Long,
    val added: Long,
    /** ID of the album, as in the rules. */
    val album: String?,
    val kind: String?,
    val rule: String?,
    val sha256: String? = null,
    val replacedBy: String? = null,
    val onServer: Boolean = false,
    /** What the gallery says instead of `taken`, if that was read in the file. Both find the photo again. */
    val fileDate: Long? = null,
) {
    companion object {
        const val HERE = "here"
        const val GONE = "gone"

        /** The server has it in the trash. */
        const val TRASHED = "trashed"

        /** Deleted for good on the server. */
        const val DELETED = "deleted"

        /**
         * The user has removed it from Arciva without a server. Whatever happens to the file, only the
         * user brings the photo back, with its stars and edits. No backup sends it.
         */
        const val REMOVED = "removed"

        /** The file has another content now, which is the photo `replacedBy`. */
        const val OLD = "old"

        /** Two rows have turned out to be the same photo. `kept` is the one whose ID stays. */
        fun merge(kept: PhotoRow, other: PhotoRow): PhotoRow {
            // What is in the gallery describes it best. What the server said counts for the content.
            val best = if (kept.state != HERE && other.state == HERE) other else kept
            val next = if (best === kept) other else kept
            val state = listOf(TRASHED, DELETED, REMOVED, HERE, GONE, OLD).first { it == kept.state || it == other.state }
            return best.copy(
                id = kept.id,
                state = state,
                album = best.album ?: next.album,
                kind = best.kind ?: next.kind,
                rule = best.rule ?: next.rule,
                sha256 = best.sha256 ?: next.sha256,
                replacedBy = if (state == OLD) (best.replacedBy ?: next.replacedBy).takeUnless { it == kept.id || it == other.id } else null,
                onServer = kept.onServer || other.onServer,
            )
        }
    }
}

/** A place in the gallery. The ID of Android counts only inside of a volume. */
data class Spot(val volume: String, val mediaId: Long)

/** Where the file of a photo was seen the last time. */
data class PlaceRow(
    val photo: String,
    val spot: Spot,
    val folder: String?,
    val name: String,
    val size: Long,
    val taken: Long,
    /** Changes with the file. */
    val version: String,
    /** Whether the date in the file was read. Null if Android knows it, so nobody has to. */
    val isRead: Boolean? = null,
)

/** Stars, label, flag and edits of a photo in a project. */
data class MarkRow(
    val rating: Int?,
    val label: String?,
    val flag: String?,
    val edits: String?,
    val addedAt: Long?,
    /** Edits move it as well. */
    val updatedAt: Long?,
    /** When the user set the oldest mark that still waits for the server. Null if none does. */
    val markedAt: Long? = null,
) {
    companion object {
        /** As for two devices: the newer one wins. What it does not say comes from the other. */
        fun merge(one: MarkRow, two: MarkRow): MarkRow {
            val (new, old) = if ((two.updatedAt ?: 0) > (one.updatedAt ?: 0)) two to one else one to two
            // A photo that was edited later may have the older stars.
            val (marked, other) = if ((two.markedAt ?: 0) > (one.markedAt ?: 0)) {
                two to one
            } else if ((one.markedAt ?: 0) > (two.markedAt ?: 0)) {
                one to two
            } else {
                new to old
            }
            return MarkRow(
                marked.rating ?: other.rating,
                marked.label ?: other.label,
                marked.flag ?: other.flag,
                new.edits ?: old.edits,
                listOfNotNull(new.addedAt, old.addedAt).minOrNull(),
                new.updatedAt ?: old.updatedAt,
                listOfNotNull(new.markedAt, old.markedAt).minOrNull(),
            )
        }
    }
}

/**
 * What an upload says about the photo in its project, in the words of the server. What the user
 * has never set is null and not sent: the server may have something there.
 */
data class Marks(val rating: Int?, val colorLabel: String?, val flag: String?, val at: String) {
    companion object {
        private val LABELS = listOf("None", "Red", "Green", "Blue", "Yellow", "Purple")
        private val FLAGS = setOf("picked", "rejected", "none")

        /**
         * Null if there is nothing to say. What the server would refuse is left out, as the photo counts more.
         *
         * An upload has one time for all marks. It is that of the oldest one, so that none replaces
         * something newer on the server. The interface sends the later ones with their own time.
         * Marks that do not wait any more were on the server before, so they are as old as the row.
         */
        fun of(row: MarkRow): Marks? {
            val marks = Marks(
                row.rating?.takeIf { it in 0..5 },
                LABELS.firstOrNull { it.equals(row.label, ignoreCase = true) },
                row.flag?.takeIf(FLAGS::contains),
                Instant.ofEpochMilli(row.markedAt ?: row.addedAt ?: 0).toString(),
            )
            val isSet = (marks.rating ?: 0) > 0 || (marks.colorLabel ?: "None") != "None" || (marks.flag ?: "none") != "none"
            return marks.takeIf { isSet }
        }
    }
}
