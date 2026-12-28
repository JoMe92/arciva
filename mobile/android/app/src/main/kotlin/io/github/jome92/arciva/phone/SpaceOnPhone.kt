package io.github.jome92.arciva.phone

import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.KnownFile

/**
 * Finds copies on the phone that nobody needs, because the server has the same file, or because
 * the user has deleted the photo there.
 *
 * What was sent once is not enough: the user may have deleted it on the server since then, or
 * its disk may be gone. So the server is asked right before.
 */
class SpaceOnPhone<T : Any>(
    private val api: ArcivaApi,
    /** Null for photos that were changed after they were sent. */
    private val checksum: (T) -> String?,
    /** Whether changes of the photo wait on this phone. The server says which ID it has there. */
    private val hasChanges: (photo: T, sha256: String, assetId: String?) -> Boolean = { _, _, _ -> false },
    /**
     * Whether the file still has this checksum, which is from the time of the backup. Some apps
     * change a file without a new date, and then nobody else has the new one.
     */
    private val isUnchanged: (photo: T, sha256: String) -> Boolean,
    /** Another one after each change of the file, and quick to get. Null if nobody can tell. */
    private val stateOf: (T) -> Any?,
) {
    /** A photo that can go, and what was true when that was found out. */
    private class Checked(val sha256: String, val isDeleted: Boolean, val state: Any)

    private val checked = HashMap<T, Checked>()

    class Found<T>(
        val safe: List<T>,
        /** Those of them that are nowhere any more afterwards. */
        val lastCopies: Set<T>,
        val kept: Int,
        val withChanges: Int,
        /** They can still be restored, so their file has to stay. */
        val inTrash: Int,
        val more: Boolean,
    )

    /**
     * At most `limit` of the photos that can go, in their order. Those that the server has only go
     * if `isWanted` says so. With `deletedToo`, all go that the user has deleted for good.
     */
    fun find(photos: List<T>, limit: Int, deletedToo: Boolean = false, isWanted: (T) -> Boolean = { true }): Found<T> {
        val safe = mutableListOf<T>()
        val lastCopies = mutableSetOf<T>()
        var kept = 0
        var withChanges = 0
        var inTrash = 0
        var looked = 0
        for (batch in photos.chunked(BATCH)) {
            if (safe.size >= limit) break
            val checksums = batch.map(checksum)
            val states = checksums.filterNotNull().distinct().let { if (it.isEmpty()) emptyMap() else api.check(it) }
            for ((photo, sha256) in batch.zip(checksums)) {
                if (safe.size >= limit) break
                looked++
                // From before the file is read, so that a change meanwhile is seen as well.
                val state by lazy { stateOf(photo) }
                val known = sha256?.let(states::get)
                val isDeleted = deletedToo && known?.state == ArcivaApi.DELETED
                when {
                    deletedToo && known?.state == ArcivaApi.TRASHED -> inTrash++
                    !isDeleted && !isWanted(photo) -> Unit
                    known == null || !isDeleted && known.state != ArcivaApi.PRESENT -> kept++
                    hasChanges(photo, sha256, known.assetId) -> withChanges++
                    state == null || !isUnchanged(photo, sha256) -> kept++
                    else -> {
                        checked[photo] = Checked(sha256, isDeleted, state!!)
                        safe += photo
                        if (isDeleted) lastCopies += photo
                    }
                }
            }
        }
        return Found(safe, lastCopies, kept, withChanges, inTrash, more = looked < photos.size)
    }

    /**
     * To read many files takes minutes. So this looks once more, without reading them, at what
     * `find` has found: those stay whose file or whose state on the server is another one now.
     */
    fun again(found: Found<T>): Found<T> {
        val states = found.safe.map { checked.getValue(it).sha256 }.distinct().chunked(BATCH).map(api::check)
            .fold(emptyMap<String, KnownFile>()) { all, some -> all + some }
        val safe = found.safe.filter { photo ->
            val before = checked.getValue(photo)
            val known = states[before.sha256]
            known?.state == (if (before.isDeleted) ArcivaApi.DELETED else ArcivaApi.PRESENT) &&
                !hasChanges(photo, before.sha256, known.assetId) && isAsBefore(photo)
        }
        return Found(
            safe, safe.filterTo(mutableSetOf()) { checked.getValue(it).isDeleted }, found.kept + found.safe.size - safe.size,
            found.withChanges, found.inTrash, found.more,
        )
    }

    /** Whether nobody has changed the file since `find`. */
    fun isAsBefore(photo: T) = checked[photo]?.let { it.state == stateOf(photo) } ?: false

    private companion object {
        const val BATCH = 200
    }
}
