package io.github.jome92.arciva.backup

import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.ForegroundInfo
import androidx.work.Worker
import androidx.work.WorkerParameters
import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.MainActivity
import io.github.jome92.arciva.R
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import java.io.IOException
import java.util.concurrent.ExecutionException

/** Sends the photos that the server does not have yet, also while the app is closed. */
class BackupWorker(context: Context, parameters: WorkerParameters) : Worker(context, parameters) {
    /** What is sent at the moment, for the interface. */
    class Progress(val name: String, val sent: Long, val size: Long)

    private val settings = BackupSettings(context)
    private var shownAt = 0L

    override fun doWork(): Result {
        val origin = Server.saved(applicationContext) ?: return Result.success()
        val account = settings.account ?: return Result.success()
        if (!PhoneMedia(applicationContext).isPermitted()) return stop(NOT_PERMITTED)
        showInForeground()
        return try {
            val api = ArcivaApi(origin, WebCookies(origin))
            if (api.account() != account) return stop(OTHER_ACCOUNT)
            val log = BackupLog(BackupDatabase.of(applicationContext), "$origin $account")
            if (inputData.getBoolean(TRY_AGAIN, false) && runAttemptCount == 0) log.forgetFailures()
            if (sendAll(api, log)) {
                settings.problem = null
                settings.completedAt = System.currentTimeMillis()
                Result.success()
            } else {
                Result.retry()
            }
        } catch (error: ApiError) {
            if (error.status == 401) return stop(SIGNED_OUT)
            settings.problem = error.message
            Result.retry()
        } catch (_: IOException) {
            settings.problem = NO_CONNECTION
            Result.retry()
        } finally {
            progress = null
        }
    }

    /** Trying again changes nothing until the user does something. */
    private fun stop(problem: String): Result {
        settings.problem = problem
        return Result.success()
    }

    private fun sendAll(api: ArcivaApi, log: BackupLog): Boolean {
        while (true) {
            val waiting = waiting(PhoneMedia(applicationContext).photos(), settings.albums, log.entries())
            // Photos may have been taken in the meantime, so it looks until there is nothing left.
            if (waiting.isEmpty()) return true
            var number = 0
            var last: String? = null
            val sender = Sender(api, log, ::isStopped) { file, sent ->
                if (file.key != last) {
                    last = file.key
                    number++
                }
                progress = Progress(file.name, sent, file.size)
                showProgress(number, waiting.size)
            }
            if (!sender.send(waiting.asSequence())) return false
        }
    }

    /**
     * Long backups need it: otherwise Android stops them after ten minutes. It does not allow it
     * if the app is closed. Then the work goes on in parts.
     */
    private fun showInForeground() {
        val notification = notification(null)
        val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIFICATION, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(NOTIFICATION, notification)
        }
        try {
            setForegroundAsync(info).get()
        } catch (_: ExecutionException) {
            return
        }
    }

    // Without the permission, Android just does not show it.
    @SuppressLint("MissingPermission")
    private fun showProgress(number: Int, count: Int) {
        val now = System.currentTimeMillis()
        if (now - shownAt < 1_000) return
        shownAt = now
        NotificationManagerCompat.from(applicationContext).notify(NOTIFICATION, notification("$number / $count"))
    }

    private fun notification(progress: String?): Notification {
        NotificationManagerCompat.from(applicationContext).createNotificationChannel(
            NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
                .setName(applicationContext.getString(R.string.backup_channel))
                .build(),
        )
        val open = PendingIntent.getActivity(
            applicationContext,
            0,
            Intent(applicationContext, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(applicationContext, CHANNEL)
            .setSmallIcon(R.drawable.ic_backup)
            .setContentTitle(applicationContext.getString(R.string.backup_running))
            .setContentText(progress)
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    companion object {
        const val TRY_AGAIN = "try-again"
        const val NOT_PERMITTED = "not-permitted"
        const val OTHER_ACCOUNT = "other-account"
        const val SIGNED_OUT = "signed-out"
        const val NO_CONNECTION = "no-connection"
        private const val CHANNEL = "backup"
        private const val NOTIFICATION = 1

        @Volatile
        var progress: Progress? = null
            private set

        /** Chosen photos that are not done, and whose last version did not fail. */
        fun waiting(photos: List<PhonePhoto>, albums: Set<String>?, entries: Map<String, BackupLog.Entry>) =
            PhoneMedia.chosen(photos, albums).filter { photo ->
                val entry = entries[photo.key]
                entry == null || entry.version != photo.version || entry.state == BackupLog.OPEN
            }
    }
}
