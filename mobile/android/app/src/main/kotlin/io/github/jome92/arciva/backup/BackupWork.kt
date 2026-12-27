package io.github.jome92.arciva.backup

import android.content.Context
import android.os.SystemClock
import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import java.io.IOException

/** One run of the backup with the settings of this phone. Android starts it in several ways. */
class BackupWork(
    private val context: Context,
    /** Only files that may be sent on a metered network. */
    private val mobile: Boolean,
    private val stopped: () -> Boolean,
    private val show: (String) -> Unit,
    /** The rule whose files come first. */
    private val first: String? = null,
) {
    /** What is sent at the moment, for the interface. */
    class Progress(val account: String, val name: String, val sent: Long, val size: Long)

    enum class End {
        DONE,

        /** Trying again helps. */
        LATER,

        /** Trying again changes nothing until the user does something. */
        WAITS,
    }

    private val settings = BackupSettings(context)
    private val files = BackupFiles(context, settings)

    /** The caller has the [turn]. */
    fun run(): End {
        val origin = Server.saved(context) ?: return End.WAITS
        if (files.networks(origin).isEmpty()) return End.DONE
        return try {
            send(origin)
        } catch (error: ApiError) {
            if (error.status == 401) return waits(Conditions.SIGNED_OUT)
            later(error.message)
        } catch (_: Server.OtherServer) {
            later(Conditions.OTHER_SERVER)
        } catch (_: IOException) {
            // Whoever is stopped has no connection any more, and that is no problem.
            if (stopped()) End.LATER else later(Conditions.NO_CONNECTION)
        } finally {
            progress = null
        }
    }

    private fun waits(problem: String): End {
        settings.problem = problem
        return End.WAITS
    }

    private fun later(problem: String?): End {
        settings.problem = problem
        return End.LATER
    }

    private fun send(origin: String): End {
        val api = ArcivaApi(origin, WebCookies(origin)) { Server.check(context, origin) }
        val account = api.account()
        val log = BackupLog.of(context, origin, account)
        files.picked.tidy("$origin $account", log)
        val others = settings.imports.any { it.account == account } || files.picked.waiting("$origin $account").isNotEmpty()
        val mine = settings.enabled && settings.account == account
        if (!mine && !others) return waits(Conditions.OTHER_ACCOUNT)
        val permitted = files.media.isPermitted()
        if (mine && !permitted && !others) return waits(Conditions.NOT_PERMITTED)
        settings.problem = null

        val rules = if (mine && permitted) settings.rules else emptyList()
        var gallery: GalleryState? = null
        fun queue(): List<Queued> {
            // Before the photos, so that one that comes in between counts as new.
            gallery = files.media.newest()
            return files.queue(files.photos(), rules, origin, account).files.sortedByDescending { it.rule != null && it.rule == first }
        }
        if (rules.isNotEmpty() && settings.doubted.isNotEmpty()) {
            BackupRun.doubt(log, settings.doubted)
            settings.trust()
        }
        if (rules.isNotEmpty() && !log.marked) BackupRun.mark(api, log, files.photos())
        val run = BackupRun(
            api, log, ::queue, mobile, Metered(context)::now, stopped,
            onFinished = { file, reason ->
                if (reason == null) (file.file as? PickedFile)?.let { files.picked.forget(it, log) }
            },
        ) { file, sent, number, of ->
            progress = Progress(account, file.name, sent, file.size)
            show("$number / $of")
        }
        if (!run.run()) return End.LATER
        if (mine && !permitted) return waits(Conditions.NOT_PERMITTED)
        if (!mine) return End.DONE
        val seen = gallery
        val entries = log.entries()
        // This run may have left files that wait for another network.
        val left = queue().any { BackupQueue.isWaiting(it, entries[it.key], log) }
        if (!left) settings.completedAt = System.currentTimeMillis()
        CatchUp.afterRun(left && mobile, planForWifi = { BackupSchedule.runWithWifi(context) }) {
            seen?.let { settings.gallerySeen = it }
        }
        return End.DONE
    }

    /** Asks Android only once a second, as it is needed for each part of a file. */
    private class Metered(private val context: Context) {
        private var askedAt = 0L
        private var last = false

        fun now(): Boolean {
            val time = SystemClock.elapsedRealtime()
            if (askedAt == 0L || time - askedAt > 1_000) {
                last = networkOf(context) == Network.METERED
                askedAt = time
            }
            return last
        }
    }

    companion object {
        val turn = Turn()

        @Volatile
        var progress: Progress? = null
            private set
    }
}
