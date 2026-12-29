package io.github.jome92.arciva.backup

import android.annotation.SuppressLint
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import androidx.annotation.RequiresApi
import io.github.jome92.arciva.R
import java.util.concurrent.atomic.AtomicBoolean

/**
 * The first backup of a rule, which the user starts and watches. Android gives such a transfer
 * more time than other work: the 6 hours a day do not count for it. Since Android 14.
 */
// Its numbers have a place of their own, see `jobs`.
@SuppressLint("SpecifyJobSchedulerIdRange")
class BackupTransfer : JobService() {
    @Volatile
    private var current = AtomicBoolean(true)

    override fun onStartJob(parameters: JobParameters): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return false
        val notification = ProgressNotification(applicationContext, R.string.backup_running, NOTIFICATION)
        setNotification(parameters, NOTIFICATION, notification.make(null), JOB_END_NOTIFICATION_POLICY_REMOVE)
        // One for each start, so that an old one never goes on.
        val stopped = AtomicBoolean(false)
        current = stopped
        val rule = parameters.extras.getString(RULE)
        val mobile = parameters.extras.getBoolean(MOBILE)
        Thread {
            val turn = BackupWork.turn
            if (!turn.takeFirst(stopped::get)) return@Thread
            val end = try {
                BackupWork(applicationContext, mobile, stopped::get, notification::show, rule).run()
            } catch (_: Exception) {
                // Here nobody else catches it, and the app would end. Also an answer without the
                // expected fields, for example from a proxy.
                BackupWork.End.LATER
            } finally {
                BackupSchedule.runMissed(applicationContext, turn.leave())
            }
            if (stopped.get()) return@Thread
            // What is left, for example after a break of the connection, is for the usual runs.
            if (end == BackupWork.End.LATER || end == BackupWork.End.AWAY) BackupSchedule.run(applicationContext)
            jobFinished(parameters, false)
        }.start()
        return true
    }

    /** The network is gone, or Android needs its power. What arrived stays, and Android starts it again. */
    override fun onStopJob(parameters: JobParameters): Boolean {
        current.set(true)
        return true
    }

    companion object {
        private const val JOB = 1
        private const val NOTIFICATION = 4
        private const val RULE = "rule"
        private const val MOBILE = "mobile"

        // WorkManager gives numbers to jobs as well, so these have a place of their own.
        @RequiresApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
        private fun jobs(context: Context) = context.getSystemService(JobScheduler::class.java).forNamespace("arciva-transfer")

        /** Returns false if Android does not allow it. The app has to be open. */
        fun start(context: Context, rule: Rule, bytes: Long): Boolean {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return false
            val network = if (rule.mobileData) WorkNetwork.ANY else WorkNetwork.forAll(context)
            val job = network.addTo(JobInfo.Builder(JOB, ComponentName(context, BackupTransfer::class.java)))
                .setUserInitiated(true)
                .setEstimatedNetworkBytes(JobInfo.NETWORK_BYTES_UNKNOWN.toLong(), bytes)
                .setExtras(
                    PersistableBundle().apply {
                        putString(RULE, rule.id)
                        putBoolean(MOBILE, rule.mobileData)
                    },
                )
                .build()
            return jobs(context).schedule(job) == JobScheduler.RESULT_SUCCESS
        }

        /** After a change of the settings or of the login. The usual runs go on. */
        fun cancel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) jobs(context).cancel(JOB)
        }
    }
}
