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
class ProgressNotification(
    private val context: Context,
    @param:StringRes private val title: Int,
    private val id: Int,
    private val channel: Channel = BACKUP,
    private val cancel: PendingIntent? = null,
) {
    class Channel(val id: String, @param:StringRes val name: Int)

    private var shownAt = 0L

    // Without the permission, Android just does not show it.
    @SuppressLint("MissingPermission")
    fun show(progress: String, done: Long = 0, total: Long? = null) {
        val now = System.currentTimeMillis()
        if (now - shownAt < 1_000) return
        shownAt = now
        NotificationManagerCompat.from(context).notify(id, make(progress, done, total))
    }

    fun make(progress: String?, done: Long = 0, total: Long? = null): Notification = usual(progress).run {
        if (total != null && total > 0) setProgress(100, (done * 100 / total).toInt(), false)
        if (cancel != null) addAction(0, context.getString(R.string.download_cancel), cancel)
        setOngoing(true).build()
    }

    /** What has become of it. It stays until the user has seen it. */
    fun makeLast(text: String, open: PendingIntent?): Notification = usual(text).run {
        if (open != null) setContentIntent(open)
        setAutoCancel(true).build()
    }

    private fun usual(text: String?): NotificationCompat.Builder {
        NotificationManagerCompat.from(context).createNotificationChannel(
            NotificationChannelCompat.Builder(channel.id, NotificationManagerCompat.IMPORTANCE_LOW)
                .setName(context.getString(channel.name))
                .build(),
        )
        val open = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(context, channel.id)
            .setSmallIcon(R.drawable.ic_backup)
            .setContentTitle(context.getString(title))
            .setContentText(text)
            .setContentIntent(open)
            .setOnlyAlertOnce(true)
    }

    companion object {
        val BACKUP = Channel("backup", R.string.backup_channel)
        val DOWNLOADS = Channel("downloads", R.string.download_channel)
    }
}
