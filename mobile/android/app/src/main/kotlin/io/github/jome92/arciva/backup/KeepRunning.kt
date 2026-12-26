package io.github.jome92.arciva.backup

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.PersistableBundle
import java.util.UUID

/** Work and the job that keeps it running. The work lasts as long as the job, and the job as long as the work. */
class Kept<T : Any>(private val end: (T) -> Unit) {
    private val lock = Object()
    private var job: T? = null
    private var isOver = false
    private var wasLost = false

    /** The work must stop: Android would freeze it, or its network is gone. */
    val isLost get() = synchronized(lock) { wasLost }

    /** Returns whether the job is still needed. */
    fun started(job: T): Boolean = synchronized(lock) {
        if (isOver || wasLost) return false
        this.job = job
        lock.notifyAll()
        true
    }

    /** Android takes the job away. */
    fun lost() = synchronized(lock) {
        job = null
        wasLost = true
        lock.notifyAll()
    }

    /** Returns whether the job runs. */
    fun awaitStart(waitMs: Long): Boolean {
        val end = System.nanoTime() + waitMs * 1_000_000
        synchronized(lock) {
            while (job == null && !wasLost) {
                val left = (end - System.nanoTime()) / 1_000_000
                if (left <= 0) return false
                lock.wait(left)
            }
            return !wasLost
        }
    }

    fun finish() = synchronized(lock) {
        isOver = true
        job?.let(end)
        job = null
    }
}

/**
 * Android freezes an app in the background after some seconds, unless one of its jobs runs. The work of
 * WorkManager may have none: it can also start work by itself, and the job that comes later then ends
 * at once. So long work has this job of its own, which does nothing but run as long as the work does.
 */
class KeepRunning : JobService() {
    override fun onStartJob(parameters: JobParameters) = when (val work = work(parameters)) {
        // It is from before the app ended. WorkManager starts that work again.
        null -> false
        else -> work.started(Running(this, parameters))
    }

    override fun onStopJob(parameters: JobParameters): Boolean {
        val work = work(parameters) ?: return false
        work.lost()
        // The work plans its next run by itself. But if Android freezes or ends the app before, this job
        // wakes it once more. It is cancelled as soon as the work is over.
        return true
    }

    private class Running(val service: KeepRunning, val parameters: JobParameters)

    companion object {
        private const val WORK = "work"
        private const val WAIT_MS = 10_000L
        private val all = mutableMapOf<String, Kept<Running>>()

        /** The latest work of each number. Its job takes the place of the one before. */
        private val latest = mutableMapOf<Int, String>()

        private fun work(parameters: JobParameters) = synchronized(all) { all[parameters.extras.getString(WORK)] }

        /**
         * Does the work only while its job runs. Null if Android does not start the job. The number is
         * below 0, where neither WorkManager nor [BackupTransfer] has jobs.
         */
        fun <R : Any> during(context: Context, number: Int, network: Int, work: (Kept<*>) -> R): R? {
            require(number < 0)
            val jobs = context.getSystemService(JobScheduler::class.java)
            val token = UUID.randomUUID().toString()
            val job = JobInfo.Builder(number, ComponentName(context, KeepRunning::class.java))
                .setRequiredNetworkType(network)
                // Without a network, it needs another condition.
                .setMinimumLatency(0)
                .setExtras(PersistableBundle().apply { putString(WORK, token) })
                .build()
            val kept = Kept<Running> { it.service.jobFinished(it.parameters, false) }
            synchronized(all) {
                all[token] = kept
                latest[number] = token
            }
            try {
                if (jobs.schedule(job) != JobScheduler.RESULT_SUCCESS || !kept.awaitStart(WAIT_MS)) return null
                return work(kept)
            } finally {
                kept.finish()
                synchronized(all) {
                    all.remove(token)
                    if (latest[number] == token) {
                        latest.remove(number)
                        // It may not have started yet.
                        jobs.cancel(number)
                    }
                }
            }
        }
    }
}
