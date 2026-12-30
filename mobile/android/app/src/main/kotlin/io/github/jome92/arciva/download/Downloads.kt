package io.github.jome92.arciva.download

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import androidx.annotation.StringRes
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.edit
import androidx.work.BackoffPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.workDataOf
import io.github.jome92.arciva.FilesPlugin
import io.github.jome92.arciva.R
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.backup.ProgressNotification
import io.github.jome92.arciva.forLog
import io.github.jome92.arciva.offline.Offline
import java.util.UUID
import java.util.concurrent.TimeUnit

/**
 * Files of a server without HTTPS. The system could load them too, but it would send the login
 * whenever it wants, without a question who the server is. So the app does it, see [DownloadWorker].
 */
object Downloads {
    private const val KEY = "all"
    const val ID = "id"

    private fun list(context: Context): DownloadList {
        val settings = context.applicationContext.getSharedPreferences("downloads", Context.MODE_PRIVATE)
        return DownloadList({ settings.getString(KEY, null) }) { settings.edit(commit = true) { putString(KEY, it) } }
    }

    // One list for the whole app, as each change reads it first.
    @Volatile
    private var known: DownloadList? = null
    private fun all(context: Context) = known ?: synchronized(this) { known ?: list(context).also { known = it } }

    fun find(context: Context, id: String) = all(context).find(id)
    fun change(context: Context, id: String, how: (Download) -> Download) = all(context).change(id, how)

    fun start(context: Context, url: String, name: String, type: String?, anyNetwork: Boolean) =
        start(context, UUID.randomUUID().toString(), url, name, type, anyNetwork)

    private fun start(context: Context, id: String, url: String, name: String, type: String?, anyNetwork: Boolean) {
        val uri = Uri.parse(url)
        val origin = Server.saved(context) ?: return
        val path = uri.encodedPath.orEmpty() + (uri.encodedQuery?.let { "?$it" } ?: "")
        all(context).add(Download(id, 0, origin, path, name, type, Offline.account(context), anyNetwork, System.currentTimeMillis()))
        enqueue(context, id, anyNetwork, ExistingWorkPolicy.KEEP)
    }

    fun enqueue(context: Context, id: String, anyNetwork: Boolean, policy: ExistingWorkPolicy) {
        val work = OneTimeWorkRequestBuilder<DownloadWorker>()
            .setInputData(workDataOf(ID to id, DownloadWorker.NUMBER to find(context, id)?.number, DownloadWorker.ANY to anyNetwork))
            .setConstraints(DownloadWorker.network(context, anyNetwork).constraints())
            .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(name(id), policy, work)
    }

    private fun name(id: String) = "download-$id"

    /** Ends it, and leaves nothing of it. */
    fun cancel(context: Context, id: String) {
        // First, so that a run that goes on for a moment cannot finish it.
        val gone = all(context).remove(id) ?: return
        WorkManager.getInstance(context).cancelUniqueWork(name(id))
        deletePart(context, gone)
        NotificationManagerCompat.from(context).cancel(gone.number)
    }

    /** It is complete, or cannot be. Returns false if somebody has ended it before. */
    fun finish(context: Context, id: String) = all(context).remove(id) != null

    fun deletePart(context: Context, download: Download) = try {
        PartFile.find(context, download)?.delete()
    } catch (error: RuntimeException) {
        Log.w("ArcivaDownload", "A part could not be deleted", error.forLog())
    }

    /** Says how it has ended. With a file, a tap opens it. Without the permission, Android just does not show it. */
    @SuppressLint("MissingPermission")
    fun tell(context: Context, download: Download, @StringRes what: Int, file: Uri? = null) {
        val open = file?.let {
            val show = Intent(Intent.ACTION_VIEW).setDataAndType(it, context.contentResolver.getType(it))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            PendingIntent.getActivity(context, download.number, Intent.createChooser(show, null), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        val notification = ProgressNotification(context, what, download.number, ProgressNotification.DOWNLOADS).makeLast(download.name, open)
        // The one with the progress goes away with the work, and has the same number.
        NotificationManagerCompat.from(context).notify(download.id, download.number, notification)
    }

    /** Wake downloads waiting for the cloud, with the original login and network restrictions. */
    fun resume(context: Context) {
        val origin = Server.saved(context) ?: return
        val account = Offline.account(context)
        val work = WorkManager.getInstance(context)
        for (file in all(context).all()) {
            if (file.origin != origin || file.account != account) continue
            val jobs = work.getWorkInfosForUniqueWork(name(file.id)).get()
            if (jobs.any { it.state == WorkInfo.State.ENQUEUED && it.runAttemptCount > 0 }) {
                enqueue(context, file.id, file.anyNetwork, ExistingWorkPolicy.REPLACE)
            }
        }
    }

    /** Somebody else is logged in, or nobody, or there is another server. */
    fun endOthers(context: Context, account: String?) {
        val origin = Server.saved(context)
        all(context).all().filter { it.origin != origin || it.account != account }.forEach { cancel(context, it.id) }
    }

    /**
     * Versions before have given such files to the system, together with the login. What is not
     * complete begins again here. That happens once, as the system does not have it afterwards.
     */
    @Synchronized
    fun takeOver(context: Context) {
        try {
            val system = context.getSystemService(DownloadManager::class.java) ?: return
            val open = DownloadManager.STATUS_PENDING or DownloadManager.STATUS_RUNNING or DownloadManager.STATUS_PAUSED
            val origin = Server.saved(context)
            val account = Offline.account(context)
            val found = system.query(DownloadManager.Query().setFilterByStatus(open)).use { rows ->
                val (id, url, title) = listOf(DownloadManager.COLUMN_ID, DownloadManager.COLUMN_URI, DownloadManager.COLUMN_TITLE)
                    .map(rows::getColumnIndexOrThrow)
                generateSequence { if (rows.moveToNext()) Triple(rows.getLong(id), rows.getString(url).orEmpty(), rows.getString(title)) else null }.toList()
            }
            for ((id, url, title) in found) {
                if (!url.startsWith("http:")) continue
                // It may have been completed in this moment.
                val isOpen = system.query(DownloadManager.Query().setFilterById(id).setFilterByStatus(open)).use { it.count > 0 }
                if (!isOpen) continue
                // Nobody knows any more whether it may use mobile data.
                val name = FilesPlugin.fileName(title.orEmpty())
                if (account != null && origin != null && url.startsWith("$origin/")) {
                    start(context, "system-$id", url, name, null, anyNetwork = false)
                } else {
                    tell(context, Download("system-$id", 0, "", "", name, null, null, false, 0), R.string.download_signed_out)
                }
                system.remove(id)
            }
        } catch (error: RuntimeException) {
            // Some phones have switched that part of the system off.
            Log.w("ArcivaDownload", "Could not look for older downloads", error.forLog())
        }
    }
}

/** The button of the notification. */
class CancelDownload : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Downloads.cancel(context, intent.getStringExtra(Downloads.ID) ?: return)
    }
}

/** Not only when somebody opens the app: until then, the system could still load older downloads. */
class AfterUpdate : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) Downloads.takeOver(context)
    }
}
