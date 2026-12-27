package io.github.jome92.arciva.card

import android.app.job.JobInfo
import android.content.Context
import android.net.Uri
import android.os.Build
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.R
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.UnreadableFile
import io.github.jome92.arciva.WebCookies
import io.github.jome92.arciva.backup.BackupDatabase
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.Entry
import io.github.jome92.arciva.backup.LongWorker
import io.github.jome92.arciva.backup.Sender
import io.github.jome92.arciva.backup.SourceFile
import java.io.IOException

/** Imports a memory card or drive, as [CardSettings] says. */
class CardWorker(context: Context, parameters: WorkerParameters) :
    LongWorker(context, parameters, R.string.card_running, notificationId = 2, JobInfo.NETWORK_TYPE_NONE) {
    /** For the interface. */
    class Progress(val name: String, val done: Int, val total: Int, val bytes: Long, val totalBytes: Long)

    private val settings = CardSettings(context)

    override fun again() = start(applicationContext)

    override fun doWork(): Result {
        val card = settings.current ?: return Result.success()
        settings.clearFailures()
        return keptRunning { import(card) }
    }

    private fun import(card: CardImport): Result {
        return try {
            val files = Card(applicationContext, Uri.parse(card.tree)).files(card.project)
            val finished = if (card.copy) copy(card, files) else send(card, files)
            if (finished) end(null) else Result.retry()
        } catch (error: ApiError) {
            if (error.status == 401) return end("signed-out")
            settings.problem = error.message
            Result.retry()
        } catch (_: CardGone) {
            end("card-gone")
        } catch (_: NoSpace) {
            end("no-space")
        } catch (_: OtherAccount) {
            end("other-account")
        } catch (_: Server.OtherServer) {
            settings.problem = "other-server"
            Result.retry()
        } catch (_: IOException) {
            settings.problem = "no-connection"
            Result.retry()
        } finally {
            progress = null
        }
    }

    /** With a problem, the user has to do something and starts it again. */
    private fun end(problem: String?): Result {
        settings.problem = problem
        settings.finished = true
        return Result.success()
    }

    private fun copy(card: CardImport, files: List<CardFile>): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw NoSpace()
        val log = BackupLog(BackupDatabase.of(applicationContext), "copies ${card.folder}")
        val copies = PhoneCopies(applicationContext, ::mustStop)
        val count = Count(files)
        val backup = BackupSettings(applicationContext)
        // First, so that a photo is never copied without anybody knowing where it belongs.
        val isCard = Card.isRemovable(Uri.parse(card.tree))
        backup.addImport(card.account, card.folder, card.project, card.title, isCard)
        val known = log.known()
        settings.besides = files.count { copies.isBesides(it, card.folder) }
        for (file in files) {
            if (mustStop) return false
            val folder = listOfNotNull(card.folder, file.folder).joinToString("/")
            val before = known[file.key]?.takeIf { it.version == file.version && it.done }
            // The user may have deleted the copy since then. Then it is made again, also if the server
            // has the photo: only the server could say so, and the card may be erased after this.
            if (before?.assetId?.let(copies::isThere) != true) {
                try {
                    val place = copies.find(file, folder)
                        ?: copies.copy(file, folder, file.modified) { count.show(file, it) }
                        ?: return false
                    log.keepCopy(file, place)
                } catch (error: UnreadableFile) {
                    // One bad file, or somebody has pulled out the card.
                    if (!isThere(card)) throw CardGone()
                    log.fail(file, UNREADABLE, tooLarge = false)
                    settings.addFailure(file.name, UNREADABLE)
                    count.finish(file)
                    continue
                } catch (_: NotAccepted) {
                    log.fail(file, NOT_ACCEPTED, tooLarge = false)
                    settings.addFailure(file.name, NOT_ACCEPTED)
                    count.finish(file)
                    continue
                } catch (_: IOException) {
                    throw NoSpace()
                }
            }
            count.finish(file)
        }
        BackupSchedule.run(applicationContext, policy = ExistingWorkPolicy.APPEND_OR_REPLACE)
        return true
    }

    private fun send(card: CardImport, files: List<CardFile>): Boolean {
        val origin = Server.saved(applicationContext) ?: throw IOException()
        val api = ArcivaApi(origin, WebCookies(origin)) { Server.check(applicationContext, origin) }
        if (api.account() != card.account) throw OtherAccount()
        if (card.project != null && card.title != null) api.createProject(card.project, card.title)
        val log = BackupLog(BackupDatabase.of(applicationContext), "$origin ${card.account} card")
        val entries = log.entries()
        val count = Count(files)
        val (done, waiting) = files.partition {
            entries[it.key]?.run { version == it.version && state == Entry.DONE } ?: false
        }
        done.forEach(count::finish)
        val sender = Sender(api, log, ::mustStop, onFinished = { file, reason ->
            if (reason != null) {
                if (!isThere(card)) throw CardGone()
                settings.addFailure(file.name, reason)
            }
            count.finish(file)
        }) { file, sent -> count.show(file, sent) }
        return sender.send(waiting.asSequence())
    }

    private fun isThere(card: CardImport) = try {
        Card(applicationContext, Uri.parse(card.tree)).files().isNotEmpty()
    } catch (_: IOException) {
        false
    }

    private inner class Count(files: List<SourceFile>) {
        private val total = files.size
        private val totalBytes = files.sumOf { it.size }
        private var done = 0
        private var bytes = 0L

        fun show(file: SourceFile, part: Long) {
            progress = Progress(file.name, done, total, bytes + part, totalBytes)
            showProgress("${done + 1} / $total")
        }

        fun finish(file: SourceFile) {
            done++
            bytes += file.size
            settings.done = done
            progress = Progress(file.name, done, total, bytes, totalBytes)
        }
    }

    private class CardGone : RuntimeException()
    private class NoSpace : RuntimeException()
    private class OtherAccount : RuntimeException()

    companion object {
        const val RUN = "card"
        private const val UNREADABLE = "The file cannot be read."
        private const val NOT_ACCEPTED =
            "This phone does not accept this kind of file. Import the card without copying it to the phone first."

        @Volatile
        var progress: Progress? = null
            private set

        /** A run that has already begun starts again, and goes on with what is left. */
        fun start(context: Context) {
            WorkManager.getInstance(context).enqueueUniqueWork(
                RUN,
                ExistingWorkPolicy.REPLACE,
                OneTimeWorkRequestBuilder<CardWorker>().build(),
            )
        }
    }
}
