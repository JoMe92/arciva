package io.github.jome92.arciva.phone

import io.github.jome92.arciva.ArcivaApi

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
     * Whether the file still has this checksum. Asked for what is nowhere else any more: the
     * checksum is from the time of the backup, and some apps change a file without a new date.
     */
    private val isUnchanged: (photo: T, sha256: String) -> Boolean,
) {
    class Found<T>(
        val safe: List<T>,
        /** So many of them are nowhere any more afterwards. */
        val deleted: Int,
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
        var deleted = 0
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
                val known = sha256?.let(states::get)
                val isDeleted = deletedToo && known?.state == ArcivaApi.DELETED
                when {
                    deletedToo && known?.state == ArcivaApi.TRASHED -> inTrash++
                    !isDeleted && !isWanted(photo) -> Unit
                    known == null || !isDeleted && known.state != ArcivaApi.PRESENT -> kept++
                    hasChanges(photo, sha256, known.assetId) -> withChanges++
                    isDeleted && !isUnchanged(photo, sha256) -> kept++
                    else -> {
                        safe += photo
                        if (isDeleted) deleted++
                    }
                }
            }
        }
        return Found(safe, deleted, kept, withChanges, inTrash, more = looked < photos.size)
    }

    private companion object {
        const val BATCH = 200
    }
}
