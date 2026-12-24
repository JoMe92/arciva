package io.github.jome92.arciva.backup

import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.annotation.StringRes
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.ForegroundInfo
import androidx.work.Worker
import androidx.work.WorkerParameters
import io.github.jome92.arciva.MainActivity
import io.github.jome92.arciva.R
import java.util.concurrent.ExecutionException

/** Work that can take hours, with a notification that says how far it is. */
abstract class LongWorker(
    context: Context,
    parameters: WorkerParameters,
    @param:StringRes private val title: Int,
    private val notificationId: Int,
) : Worker(context, parameters) {
    private var shownAt = 0L

    /**
     * Without it, Android stops the work after ten minutes. It does not allow it if the app is
     * closed. Then the work goes on in parts.
     */
    protected fun showInForeground() {
        val notification = notification(null)
        val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(notificationId, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(notificationId, notification)
        }
        try {
            setForegroundAsync(info).get()
        } catch (_: ExecutionException) {
            return
        }
    }

    // Without the permission, Android just does not show it.
    @SuppressLint("MissingPermission")
    protected fun showProgress(progress: String) {
        val now = System.currentTimeMillis()
        if (now - shownAt < 1_000) return
        shownAt = now
        NotificationManagerCompat.from(applicationContext).notify(notificationId, notification(progress))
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
            .setContentTitle(applicationContext.getString(title))
            .setContentText(progress)
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    companion object {
        private const val CHANNEL = "backup"
    }
}
