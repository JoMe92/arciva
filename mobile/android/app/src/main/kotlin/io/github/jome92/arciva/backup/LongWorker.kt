package io.github.jome92.arciva.backup

import android.app.Activity
import android.app.PendingIntent
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import androidx.annotation.StringRes
import androidx.core.content.edit
import androidx.work.ForegroundInfo
import androidx.work.WorkInfo
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.Collections
import java.util.concurrent.ExecutionException

/** Work that can take hours, with a notification that says how far it is. */
abstract class LongWorker(
    context: Context,
    parameters: WorkerParameters,
    @StringRes title: Int,
    private val notificationId: Int,
    private val network: WorkNetwork,
    channel: ProgressNotification.Channel = ProgressNotification.BACKUP,
    /** For a button that ends the work. */
    cancel: PendingIntent? = null,
) : Worker(context, parameters) {
    private val notification = ProgressNotification(context, title, notificationId, channel, cancel)

    /**
     * With a notification, Android lets the work run without a break. It does not allow it if the app is
     * closed. Then the work has a job, and goes on in parts of ten minutes.
     */
    protected fun keptRunning(work: () -> Result): Result {
        if (showInForeground()) return work()
        val begun = SystemClock.elapsedRealtime()
        val result = KeepRunning.during(applicationContext, -notificationId, network) {
            kept = it
            work()
        } ?: return Result.retry()
        // Trying again waits longer and longer, and this was no failure. But not if Android gave it
        // hardly any time: then it would start again and again.
        val hadTime = SystemClock.elapsedRealtime() - begun > PART_MS
        if (result != Result.retry() || kept?.isLost != true || isStopped || !hadTime) return result
        again()
        return Result.success()
    }

    @Volatile
    private var kept: Kept<*>? = null

    /** Asked during the work. What is sent stays, and the next run goes on with the rest. */
    protected val mustStop get() = isStopped || kept?.isLost == true

    /** Plans the same work anew. */
    protected abstract fun again()

    /**
     * The server was not there. WorkManager doubles the pause after each try, up to five hours. After
     * a day somewhere else, the photos would then wait for hours at home. `planNext` plans the same work
     * anew behind this one, so that this one can end by itself.
     */
    protected fun waitForServer(planNext: () -> Unit): Result {
        val isLong = ServerPause.isTooLong(runAttemptCount, inputData.getBoolean(ServerPause.PAUSED, false))
        // Whoever has stopped it has planned something else, or Android plans it again.
        if (!isLong || isStopped) return Result.retry()
        planNext()
        return Result.success()
    }

    private fun showInForeground(): Boolean {
        // Android would refuse it. WorkManager would not notice: it would not let Android stop the work
        // any more, and keep the phone awake.
        if (isTimeUp(applicationContext) || !mayShow(applicationContext)) return false
        val notification = this.notification.make(null)
        val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(notificationId, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(notificationId, notification)
        }
        return try {
            setForegroundAsync(info).get()
            true
        } catch (_: ExecutionException) {
            false
        }
    }

    protected fun showProgress(progress: String, done: Long = 0, total: Long? = null) = notification.show(progress, done, total)

    /**
     * Since Android 15, such work may take 6 hours a day while the app is closed. The files are
     * not to blame: the run ends like every one that was stopped, and goes on where it was.
     */
    override fun onStopped() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        if (stopReason == WorkInfo.STOP_REASON_FOREGROUND_SERVICE_TIMEOUT) {
            limits(applicationContext).edit { putLong(TIME_UP, System.currentTimeMillis()) }
        }
    }

    companion object {
        private const val TIME_UP = "time-up"
        private const val PART_MS = 60_000L
        private const val DAY_MS = 24 * 60 * 60 * 1000L

        private fun limits(context: Context) = context.getSharedPreferences("work", Context.MODE_PRIVATE)

        private fun isTimeUp(context: Context): Boolean {
            val since = System.currentTimeMillis() - limits(context).getLong(TIME_UP, 0)
            return since in 0 until DAY_MS
        }

        /**
         * The app keeps this itself. For Android, a closed app also counts as important while a memory
         * card or a transfer runs, and that is no promise that it may begin another service. The
         * screens themselves, as an old one often closes only after the new one is there.
         */
        private val screens = Collections.synchronizedSet(mutableSetOf<Activity>())
        val isAppOpen get() = screens.isNotEmpty()

        /** Since Android 12, only while somebody sees the app, or if the user lets it use the battery freely. */
        private fun mayShow(context: Context) = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || isAppOpen ||
            context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)

        fun isClosed(screen: Activity) {
            screens -= screen
        }

        /** The time of Android starts again when somebody opens the app. */
        fun isOpen(screen: Activity) {
            screens += screen
            if (limits(screen).contains(TIME_UP)) limits(screen).edit { remove(TIME_UP) }
        }
    }
}
