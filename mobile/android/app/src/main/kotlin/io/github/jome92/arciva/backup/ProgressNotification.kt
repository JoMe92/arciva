package io.github.jome92.arciva.backup

import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.annotation.StringRes
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import io.github.jome92.arciva.MainActivity
import io.github.jome92.arciva.R

/** Says how far long work is. */
class ProgressNotification(private val context: Context, @param:StringRes private val title: Int, private val id: Int) {
    private var shownAt = 0L

    // Without the permission, Android just does not show it.
    @SuppressLint("MissingPermission")
    fun show(progress: String) {
        val now = System.currentTimeMillis()
        if (now - shownAt < 1_000) return
        shownAt = now
        NotificationManagerCompat.from(context).notify(id, make(progress))
    }

    fun make(progress: String?): Notification {
        NotificationManagerCompat.from(context).createNotificationChannel(
            NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
                .setName(context.getString(R.string.backup_channel))
                .build(),
        )
        val open = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_backup)
            .setContentTitle(context.getString(title))
            .setContentText(progress)
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    private companion object {
        const val CHANNEL = "backup"
    }
}
