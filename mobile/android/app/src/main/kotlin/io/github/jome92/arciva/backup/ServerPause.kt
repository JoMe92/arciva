package io.github.jome92.arciva.backup

import android.content.Context
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequest
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkRequest
import androidx.work.workDataOf
import java.util.concurrent.TimeUnit

/** How long work waits for a server that was not there. */
object ServerPause {
    const val LONGEST_MS = 30 * 60 * 1000L

    /** Work that has already waited as long as it may. */
    const val PAUSED = "paused"

    /** `tries` have failed before this one. Work that was planned after such a pause has the same one again. */
    fun isTooLong(tries: Int, isPaused: Boolean): Boolean {
        // More than that is too long in any case, and would not fit into the number.
        return isPaused || tries > 20 || WorkRequest.DEFAULT_BACKOFF_DELAY_MILLIS shl tries > LONGEST_MS
    }

    /** Whether it waits for its time, and not only for a network. */
    fun waits(info: WorkInfo, now: Long = System.currentTimeMillis()) =
        info.state == WorkInfo.State.ENQUEUED && info.nextScheduleTimeMillis in now + 1..<Long.MAX_VALUE

    /** Plans the next run behind the one that asks for it, so that this one can end by itself. */
    fun plan(context: Context, name: String, request: OneTimeWorkRequest.Builder, isNeeded: () -> Boolean) {
        val work = WorkManager.getInstance(context)
        // Android has stopped it before, just after this. One is enough.
        if (work.getWorkInfosForUniqueWork(name).get().any { it.state == WorkInfo.State.BLOCKED }) return
        val next = request.setInitialDelay(LONGEST_MS, TimeUnit.MILLISECONDS).setInputData(workDataOf(PAUSED to true)).build()
        work.enqueueUniqueWork(name, ExistingWorkPolicy.APPEND_OR_REPLACE, next).result.get()
        // Whoever has just turned it off could not know of this one.
        if (!isNeeded()) work.cancelWorkById(next.id).result.get()
    }
}
