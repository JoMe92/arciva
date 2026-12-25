package io.github.jome92.arciva.backup

import android.content.Context
import androidx.work.WorkerParameters
import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.R
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import java.io.IOException

/** Sends the photos that the server does not have yet, also while the app is closed. */
class BackupWorker(context: Context, parameters: WorkerParameters) :
    LongWorker(context, parameters, R.string.backup_running, notificationId = 1) {
    /** What is sent at the moment, for the interface. */
    class Progress(val name: String, val sent: Long, val size: Long)

    private val settings = BackupSettings(context)

    override fun doWork(): Result {
        val origin = Server.saved(applicationContext) ?: return Result.success()
        if (!settings.enabled && settings.imports.isEmpty()) return Result.success()
        if (settings.enabled && !PhoneMedia(applicationContext).isPermitted()) return stop(NOT_PERMITTED)
        showInForeground()
        return try {
            val api = ArcivaApi(origin, WebCookies(origin)) { Server.check(applicationContext, origin) }
            val account = api.account()
            val imports = settings.imports.filter { it.account == account }
            if (settings.account != account && imports.isEmpty()) return stop(OTHER_ACCOUNT)
            for (folder in imports) {
                if (folder.project != null && folder.title != null) api.createProject(folder.project, folder.title)
            }
            val log = BackupLog(BackupDatabase.of(applicationContext), "$origin $account")
            if (inputData.getBoolean(TRY_AGAIN, false) && runAttemptCount == 0) log.forgetFailures()
            if (sendAll(api, log, account)) {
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
        } catch (_: Server.OtherServer) {
            settings.problem = OTHER_SERVER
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

    private fun sendAll(api: ArcivaApi, log: BackupLog, account: String): Boolean {
        while (true) {
            val waiting = waiting(wanted(PhoneMedia(applicationContext), settings, account), log.entries())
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
                showProgress("$number / ${waiting.size}")
            }
            if (!sender.send(waiting.asSequence())) return false
        }
    }

    companion object {
        const val TRY_AGAIN = "try-again"
        const val NOT_PERMITTED = "not-permitted"
        const val OTHER_ACCOUNT = "other-account"
        const val SIGNED_OUT = "signed-out"
        const val OTHER_SERVER = "other-server"
        const val NO_CONNECTION = "no-connection"

        @Volatile
        var progress: Progress? = null
            private set

        /** Photos of the chosen albums, and those that were copied from cards. */
        fun wanted(media: PhoneMedia, settings: BackupSettings, account: String?): List<PhonePhoto> {
            val imports = settings.imports.filter { it.account == account }
            val photos = media.photos(imports)
            val chosen = if (settings.account == account) PhoneMedia.chosen(photos, settings.albums) else emptyList()
            return (chosen + photos.filter { PhoneMedia.importOf(it.folder, imports) != null }).distinctBy(PhonePhoto::key)
        }

        /** Those that are not done, and whose last version did not fail. */
        fun waiting(photos: List<PhonePhoto>, entries: Map<String, BackupLog.Entry>) = photos.filter { photo ->
            val entry = entries[photo.key]
            entry == null || entry.version != photo.version || entry.state == BackupLog.OPEN
        }
    }
}
