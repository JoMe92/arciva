package io.github.jome92.arciva.backup

import android.content.Context
import android.database.sqlite.SQLiteException
import android.os.SystemClock
import android.util.Log
import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.LoginUnreadable
import io.github.jome92.arciva.R
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import io.github.jome92.arciva.data.MobileData
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.data.UploadCounter
import io.github.jome92.arciva.forLog
import io.github.jome92.arciva.library.BackupLibrary
import io.github.jome92.arciva.library.Library
import io.github.jome92.arciva.library.LibraryStore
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

        /** The server was not there. That can be different soon, as soon as the phone is at home. */
        AWAY,

        /** Trying again changes nothing until the user does something. */
        WAITS,
    }

    private val settings = BackupSettings(context)
    private val files = BackupFiles(context, settings, forSending = true)
    private val data = PhoneData.of(context)

    /** The caller has the [turn]. */
    fun run(): End {
        val origin = Server.saved(context) ?: return End.WAITS
        if (files.networks(origin).isEmpty()) return End.DONE
        PhoneData.correct(context)
        // Not even a question to the server.
        if (data.left() == 0L) return End.DONE
        return try {
            send(origin)
        } catch (error: ApiError) {
            if (error.status == 401) return waits(Conditions.SIGNED_OUT)
            later(error.message)
        } catch (_: LoginUnreadable) {
            later(null)
        } catch (error: LibraryUnreadable) {
            Log.w("Arciva", "The library cannot be read, so nothing is sent", error.forLog())
            later(Conditions.NO_LIBRARY)
        } catch (_: Server.OtherServer) {
            away(Conditions.OTHER_SERVER)
        } catch (_: Server.UnknownServer) {
            // The network has changed meanwhile. The interface sees that by itself.
            away(null)
        } catch (_: IOException) {
            // Whoever is stopped has no connection any more, and that is no problem.
            if (stopped()) End.LATER else away(Conditions.NO_CONNECTION)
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

    private fun away(problem: String?): End {
        settings.problem = problem
        return End.AWAY
    }

    private fun send(origin: String): End {
        val generation = Server.generation
        val api = ArcivaApi(origin, WebCookies(context, origin)) {
            if (generation != Server.generation) throw IOException()
            Server.check(context, origin, mayLearn = !UncheckedWifi.isUnchecked(context))
        }
        val account = api.accountInBackground()
        val log = BackupLog.of(context, origin, account)
        files.picked.tidy("$origin $account", log)
        val others = settings.imports.any { it.account == account } || files.picked.waiting("$origin $account").isNotEmpty()
        val mine = settings.enabled && settings.account == account
        if (!mine && !others) return waits(Conditions.OTHER_ACCOUNT)
        val permitted = files.media.isPermitted()
        if (mine && !permitted && !others) return waits(Conditions.NOT_PERMITTED)
        settings.problem = null

        val library = library(account, mine)
        val waits = library != null && library.hasChanges
        val rules = if (mine && permitted) settings.rules else emptyList()
        var gallery: GalleryChange? = null
        fun queue(): List<Queued> {
            // Before the photos, so that one that comes in between counts as new.
            gallery = files.media.newest()
            return files.queue(files.photos(account), rules, origin, account).files.sortedByDescending { it.rule != null && it.rule == first }
        }
        if (rules.isNotEmpty() && settings.doubted.isNotEmpty()) {
            BackupRun.doubt(log, settings.doubted)
            settings.trust()
        }
        if (rules.isNotEmpty() && !(log.marked && log.seen)) BackupRun.mark(api, log, files.photos(account))
        library?.let { askAgain(api, it, log) }
        // What was sent since the last look, for the numbers of the month.
        val counter = UploadCounter(data::addUpload)
        val run = BackupRun(
            api, log, ::queue, mobile, Metered(context)::now, Room(data)::now,
            { stopped() || generation != Server.generation }, library?.forBackup,
            onFinished = { file, reason ->
                if (reason == null) (file.file as? PickedFile)?.let { files.picked.forget(it, log) }
            },
        ) { file, sent, number, of ->
            counter.note(file.key, sent)
            progress = Progress(account, file.name, sent, file.size)
            // Only the interface sends them, so somebody has to open the app.
            show(if (waits) context.getString(R.string.backup_changes_wait, number, of) else "$number / $of")
        }
        if (!run.run()) return End.LATER
        // The interface may have written rows meanwhile, for files that were done before.
        try {
            library?.let { settle(api, it, log) }
        } catch (error: SQLiteException) {
            Log.w("Arciva", "The library cannot be used", error.forLog())
        }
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

    /** The local library of this account. If it cannot be read, [BackupFiles] ends the run. */
    private class AccountLibrary(val library: Library, val scope: String) {
        val store = library.store
        val forBackup = BackupLibrary(store, scope)
        val hasChanges = store.hasChanges(scope)
    }

    private fun library(account: String, mine: Boolean): AccountLibrary? = try {
        val library = Library(context)
        library.scopeOf(account)?.let { scope ->
            // A photo that was moved since then would not find its marks. Before the interface
            // has made the first rows, there is nothing to look for.
            if (mine && (library.store.hasPhotos(scope) || library.store.hasLost(scope))) library.refresh(scope, account, REFRESH_MS)
            AccountLibrary(library, scope)
        }
    } catch (error: SQLiteException) {
        Log.w("Arciva", "The library cannot be used", error.forLog())
        null
    }

    private fun settle(api: ArcivaApi, library: AccountLibrary, log: BackupLog) = try {
        library.library.settle(library.scope, log, api::check)
    } catch (error: ApiError) {
        // The backup is more important.
        if (error.status == 401) throw error
        Unit
    }

    /** Once a day about all photos. Some may be in the trash since then, or come back from it. */
    private fun askAgain(api: ArcivaApi, library: AccountLibrary, log: BackupLog) {
        try {
            settle(api, library, log)
            val askedAt = library.store.fact(library.scope, ASKED)?.toLongOrNull() ?: 0
            val all = !mobile && System.currentTimeMillis() - askedAt !in 0 until DAY_MS
            if (PhoneLibrary.askAgain(api, library.forBackup, all) && all) {
                library.store.keepFact(library.scope, ASKED, System.currentTimeMillis().toString())
            }
        } catch (error: SQLiteException) {
            Log.w("Arciva", "The library cannot be used", error.forLog())
        }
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

    /** What is left of the month. Asked once a second, as `Metered`. */
    private class Room(private val data: MobileData) {
        private var askedAt = 0L
        private var last: Long? = null

        fun now(): Long? {
            val time = SystemClock.elapsedRealtime()
            if (askedAt == 0L || time - askedAt > 1_000) {
                last = data.left()
                askedAt = time
            }
            return last
        }
    }

    companion object {
        private const val ASKED = "app.askedAt"
        private const val DAY_MS = 24 * 60 * 60 * 1000L
        private const val REFRESH_MS = 5_000L

        val turn = Turn()

        @Volatile
        var progress: Progress? = null
            private set
    }
}
