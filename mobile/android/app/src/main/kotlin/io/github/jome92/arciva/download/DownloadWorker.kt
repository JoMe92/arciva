package io.github.jome92.arciva.download

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.system.ErrnoException
import android.system.OsConstants
import androidx.annotation.StringRes
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.WorkerParameters
import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.R
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import io.github.jome92.arciva.backup.LongWorker
import io.github.jome92.arciva.backup.ProgressNotification
import io.github.jome92.arciva.backup.UncheckedWifi
import io.github.jome92.arciva.backup.WorkNetwork
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.offline.Offline
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Loads one file of the server, also while the app is closed. */
class DownloadWorker(context: Context, parameters: WorkerParameters) : LongWorker(
    context,
    parameters,
    R.string.download_running,
    notificationId = parameters.inputData.getInt(NUMBER, 100),
    network(context, parameters.inputData.getBoolean(ANY, false)),
    ProgressNotification.DOWNLOADS,
    cancel = cancelButton(context, parameters.inputData),
) {
    private val id = parameters.inputData.getString(Downloads.ID).orEmpty()
    private val isAny = parameters.inputData.getBoolean(ANY, false)

    override fun again() = Downloads.enqueue(applicationContext, id, isAny, ExistingWorkPolicy.REPLACE)

    override fun doWork(): Result {
        if (Downloads.find(applicationContext, id) == null) return Result.success()
        if (Server.isParked(applicationContext)) return Result.retry()
        return keptRunning(::load)
    }

    private fun load(): Result {
        val download = Downloads.find(applicationContext, id) ?: return Result.success()
        if (download.isComplete) return complete(download)
        // The app has ended in the middle of it, and nobody may use that login any more.
        if (Offline.isLoggingOut(applicationContext)) return fail(download, R.string.download_signed_out)
        if (System.currentTimeMillis() - download.since > LONGEST_MS) return fail(download, R.string.download_too_long)
        // It began a few times and lost what it had each time: that would never end.
        if (download.restarts >= MOST_RESTARTS) return fail(download, R.string.download_stay_open)
        val check = {
            // While somebody uses the app, its interface asks the same server.
            Server.check(applicationContext, download.origin, mayLearn = isAppOpen || !UncheckedWifi.isUnchecked(applicationContext))
        }
        val cookies = WebCookies(applicationContext, download.origin)
        var part: PartFile? = null
        return try {
            if (!mayGoOn()) return Result.retry()
            if (download.account != null) {
                val api = ArcivaApi(download.origin, cookies, check)
                if (api.account() != download.account) return fail(download, R.string.download_signed_out)
            }
            part = PartFile.find(applicationContext, download) ?: PartFile.create(applicationContext, download).also { new ->
                val kept = Downloads.change(applicationContext, id) { it.copy(place = new.place, version = null, total = null) }
                if (kept == null) return Result.success().also { new.delete() }
            }
            val loader = FileLoader(
                download.url,
                cookies::read,
                check,
                { mustStop || !mayGoOn() },
            ) { loaded, total -> showProgress(progress(download.name, loaded, total), loaded, total) }
            if (loader.load(part, Memory())) finish(part) else Result.retry()
        } catch (error: Refused) {
            fail(download, if (error.status == 401) R.string.download_signed_out else R.string.download_refused)
        } catch (error: ApiError) {
            if (error.status == 401) fail(download, R.string.download_signed_out) else Result.retry()
        } catch (error: IOException) {
            // Whoever ends it deletes the part.
            if (Downloads.find(applicationContext, id) == null) return Result.success()
            if (isFull(error)) fail(download, R.string.download_no_space) else Result.retry()
        } finally {
            if (part != null && Downloads.find(applicationContext, id) == null && !isPublished) part.delete()
        }
    }

    private var isPublished = false

    /** The app has ended while it made the file visible. Nothing is loaded again. */
    private fun complete(download: Download): Result = try {
        finish(PartFile.find(applicationContext, download))
    } catch (_: IOException) {
        Result.retry()
    }

    /** Without a part, the file already has its last name. */
    private fun finish(part: PartFile?): Result {
        // First noted, then visible: a run after this one must not write into a file that others see.
        val download = Downloads.change(applicationContext, id) { it.copy(isComplete = true) } ?: return Result.success()
        val uri = part?.publish()
        isPublished = true
        if (!Downloads.finish(applicationContext, id)) {
            // Somebody has just ended it, or logged out.
            uri?.let { applicationContext.contentResolver.delete(it, null, null) }
            return Result.success()
        }
        Downloads.tell(applicationContext, download, R.string.download_done, uri)
        return Result.success()
    }

    private fun fail(download: Download, @StringRes why: Int): Result {
        if (Downloads.finish(applicationContext, id)) {
            Downloads.deletePart(applicationContext, download)
            Downloads.tell(applicationContext, download, why)
        }
        return Result.success()
    }

    private var lookedAt = -LOOK_MS
    private var mayGoOn = true

    /** Asked for each piece, so it looks only once in a while. */
    private fun mayGoOn(): Boolean {
        val now = SystemClock.elapsedRealtime()
        if (now - lookedAt < LOOK_MS) return mayGoOn
        lookedAt = now
        val data = PhoneData.of(applicationContext)
        val isMetered = data.status().network.metered
        mayGoOn = !Server.isParked(applicationContext) && (!isMetered || isAny && !data.isForbidden) &&
            Downloads.find(applicationContext, id) != null && !Offline.isLoggingOut(applicationContext)
        return mayGoOn
    }

    private inner class Memory : PartMemory {
        private fun now() = Downloads.find(applicationContext, id)
        override val version get() = now()?.version
        override val total get() = now()?.total

        override fun begin(version: String?, total: Long?, isLost: Boolean) =
            change { it.copy(version = version, total = total, restarts = it.restarts + if (isLost) 1 else 0) }

        override fun forget() = change { it.copy(version = null, total = null) }

        private fun change(how: (Download) -> Download) {
            Downloads.change(applicationContext, id, how) ?: throw IOException("Somebody has ended it.")
        }
    }

    companion object {
        const val NUMBER = "number"
        const val ANY = "any"

        /** The same as for the backup. */
        fun network(context: Context, isAny: Boolean) = if (isAny) WorkNetwork.ANY else WorkNetwork.forAll(context)

        private const val LOOK_MS = 1_000L
        private const val MOST_RESTARTS = 5

        /** Android keeps a file that is not complete for a week. */
        private val LONGEST_MS = TimeUnit.DAYS.toMillis(6)

        private fun progress(name: String, loaded: Long, total: Long?) =
            if (total == null || total == 0L) name else "${loaded * 100 / total} % · $name"

        private fun isFull(error: Throwable?): Boolean =
            error != null && ((error as? ErrnoException)?.errno in setOf(OsConstants.ENOSPC, OsConstants.EDQUOT) || isFull(error.cause))

        private fun cancelButton(context: Context, data: Data): PendingIntent = PendingIntent.getBroadcast(
            context,
            data.getInt(NUMBER, 100),
            Intent(context, CancelDownload::class.java).putExtra(Downloads.ID, data.getString(Downloads.ID)),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}
