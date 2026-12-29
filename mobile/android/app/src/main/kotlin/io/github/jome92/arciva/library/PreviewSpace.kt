package io.github.jome92.arciva.library

import java.io.IOException

/**
 * Recount after a process restart and when the new files can have filled the cache.
 * During the walk, count concurrent writes again rather than risk missing one. Replacements
 * and files removed by Android can only cause an earlier walk. Never keep a file index.
 */
internal class PreviewSpace(
    private val limit: Long,
    private val start: (() -> Unit) -> Unit = { action -> Thread { action() }.start() },
) {
    private var bytes = 0L
    private var checkAt = 0L
    private var checking = false

    @Synchronized
    fun written(size: Long, trim: (Long, Long) -> Long) {
        bytes += size
        if (checking || bytes < checkAt) return
        checking = true
        start {
            while (true) {
                val before = synchronized(this) { bytes }
                val remaining = try {
                    trim(limit, limit - limit / 8)
                } catch (_: IOException) {
                    null
                } catch (_: SecurityException) {
                    null
                }
                synchronized(this) {
                    bytes = bytes - before + (remaining ?: limit)
                    // Pinned pictures or a failed deletion must not cause a permanent busy loop.
                    checkAt = if (remaining != null && remaining <= limit) limit + 1
                    else (remaining ?: limit) + limit / 8
                    if (bytes < checkAt) {
                        checking = false
                        return@start
                    }
                }
            }
        }
    }
}
