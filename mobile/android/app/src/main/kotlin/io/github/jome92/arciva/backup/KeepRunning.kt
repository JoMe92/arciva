package io.github.jome92.arciva.backup

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context

/** Counts who needs a job, and ends it with the last one. Knows nothing of Android. */
class Holders<T : Any>(private val plan: () -> Unit, private val cancel: () -> Unit, private val end: (T) -> Unit) {
    private var count = 0
    private var job: T? = null

    @Synchronized
    fun hold() {
        if (count++ == 0) plan()
    }

    @Synchronized
    fun release() {
        if (--count > 0) return
        job?.let(end)
        job = null
        // It may not have started yet.
        cancel()
    }

    /** Returns whether the job is needed. It is not if the work was quicker, or if the app has ended meanwhile. */
    @Synchronized
    fun started(job: T): Boolean {
        this.job = job.takeIf { count > 0 }
        return count > 0
    }

    /** Android takes the job away. Returns whether it is needed again. */
    @Synchronized
    fun stopped(): Boolean {
        job = null
        return count > 0
    }
}

/**
 * Android freezes an app in the background after some seconds, unless one of its jobs runs. The work of
 * WorkManager may have none: it can also start work by itself, and the job that comes later then ends
 * at once. So long work has this job of its own, which does nothing but run as long as the work does.
 */
// Its number is one that WorkManager never uses.
class KeepRunning : JobService() {
    override fun onStartJob(parameters: JobParameters) = holders(this).started(Running(this, parameters))

    override fun onStopJob(parameters: JobParameters) = holders(this).stopped()

    private class Running(val service: KeepRunning, val parameters: JobParameters)

    companion object {
        private const val JOB = -1
        private var holders: Holders<Running>? = null

        @Synchronized
        private fun holders(context: Context): Holders<Running> = holders ?: run {
            val app = context.applicationContext
            val jobs = app.getSystemService(JobScheduler::class.java)
            // It asks for no network. The work itself knows which one it may use.
            val job = JobInfo.Builder(JOB, ComponentName(app, KeepRunning::class.java)).setMinimumLatency(0).build()
            Holders<Running>({ jobs.schedule(job) }, { jobs.cancel(JOB) }) { it.service.jobFinished(it.parameters, false) }
                .also { holders = it }
        }

        fun <R> during(context: Context, work: () -> R): R {
            val holders = holders(context)
            holders.hold()
            try {
                return work()
            } finally {
                holders.release()
            }
        }
    }
}
