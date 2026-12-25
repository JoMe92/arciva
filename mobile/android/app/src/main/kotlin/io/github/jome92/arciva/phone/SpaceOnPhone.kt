package io.github.jome92.arciva.phone

import io.github.jome92.arciva.ArcivaApi

/**
 * Finds copies on the phone that nobody needs, because the server has the same file.
 *
 * What was sent once is not enough: the user may have deleted it on the server since then, or
 * its disk may be gone. So the server is asked right before.
 */
class SpaceOnPhone<T : Any>(
    private val api: ArcivaApi,
    /** Null for photos that were changed after they were sent. */
    private val checksum: (T) -> String?,
) {
    class Found<T>(val safe: List<T>, val kept: Int, val more: Boolean)

    /** At most `limit` of the photos that can go, in their order. */
    fun find(photos: List<T>, limit: Int): Found<T> {
        val safe = mutableListOf<T>()
        var kept = 0
        var looked = 0
        for (batch in photos.chunked(BATCH)) {
            if (safe.size >= limit) break
            val checksums = batch.map(checksum)
            val states = checksums.filterNotNull().distinct().let { if (it.isEmpty()) emptyMap() else api.check(it) }
            for ((photo, sha256) in batch.zip(checksums)) {
                if (safe.size >= limit) break
                looked++
                if (sha256 != null && states[sha256] == PRESENT) safe += photo else kept++
            }
        }
        return Found(safe, kept, more = looked < photos.size)
    }

    private companion object {
        const val BATCH = 200
        const val PRESENT = "present"
    }
}
