package io.github.jome92.arciva.library

import android.database.sqlite.SQLiteCantOpenDatabaseException
import android.database.sqlite.SQLiteDiskIOException
import android.database.sqlite.SQLiteException
import android.database.sqlite.SQLiteFullException
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.forLog
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.pageThread
import java.io.IOException
import java.util.concurrent.ExecutorService
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONArray
import org.json.JSONObject

/**
 * Keeps the rows of the interface. What they mean, only the interface knows. The interface comes
 * from a server, so it reaches nothing here but the tables of the library.
 */
@CapacitorPlugin(name = "ArcivaLibrary")
class LibraryPlugin : Plugin() {
    private val library by lazy { Library(context) }

    // Plugins share one thread, on which others wait for the network. Rows must not wait for that,
    // nor for a file that is being read.
    private val rows = pageThread()
    private val files = pageThread()
    private val asking = pageThread()
    private val later = Handler(Looper.getMainLooper())
    private val told = AtomicBoolean(false)

    /** The library whose old rows were compared with the backup since the app was opened. */
    @Volatile
    private var settled: String? = null

    private val listener = object : LibraryEvents.Listener {
        override fun renamed(photo: Renamed) =
            notifyListeners("photoId", JSObject().put("from", photo.from).put("to", photo.to))

        /** A backup changes a row with each photo. Once a second is enough. */
        override fun changed() {
            if (!told.compareAndSet(false, true)) return
            later.postDelayed({
                told.set(false)
                notifyListeners("changed", JSObject())
            }, PAUSE_MS)
        }
    }

    /** The server that this page was opened for. Null without one. */
    private var server: String? = null

    override fun load() {
        server = Server.saved(context)
        LibraryEvents.listeners += listener
    }

    override fun handleOnStop() {
        LibraryPictures.cancelRegions()
    }

    override fun handleOnDestroy() {
        LibraryEvents.listeners -= listener
        later.removeCallbacksAndMessages(null)
        rows.shutdown()
        files.shutdown()
        asking.shutdown()
    }

    private fun answer(call: PluginCall, on: ExecutorService, action: () -> JSObject) = on.execute {
        try {
            call.resolve(action())
        } catch (error: Refused) {
            call.reject(error.message, "refused")
        } catch (_: SQLiteFullException) {
            call.reject("The phone is full. Nothing was saved.", "full")
        } catch (error: SQLiteDiskIOException) {
            call.reject("The storage of the phone does not work. Nothing was saved.", "storage", error)
        } catch (error: SQLiteCantOpenDatabaseException) {
            call.reject("The library cannot be opened. The phone may be full.", "storage", error)
        } catch (error: SQLiteException) {
            // Mostly a mistake in the statement, which the interface has written itself.
            call.reject(error.message ?: "The library cannot do this.", "failed", error)
        } catch (error: RuntimeException) {
            // Otherwise the whole app would end.
            call.reject("The library cannot do this.", "failed", error)
        }
    }

    @PluginMethod
    fun run(call: PluginCall) = answer(call, rows) {
        val steps = call.data.optJSONArray("steps") ?: throw Refused("What should be done?")
        val all = (0 until steps.length()).map { index ->
            val step = steps.optJSONObject(index) ?: throw Refused("A step is a statement with its values.")
            val sql = step.opt("sql") as? String ?: throw Refused("A step needs a statement.")
            Statement.of(sql) to valuesOf(step)
        }
        JSObject().put("results", library.store.run(all))
    }

    private fun valuesOf(step: JSONObject): List<Any?> {
        if (step.isNull("values")) return emptyList()
        val values = step.opt("values") as? JSONArray ?: throw Refused("The values are a list.")
        return (0 until values.length()).map(values::get)
    }

    /**
     * After the server was changed, the old page lives on for a moment. What it still asks for must
     * not go into the library of the new server, or into the one without a server, which every
     * account of this phone may take over.
     */
    private fun scope(): String {
        val scope = library.scope()
        if (Server.saved(context) != server) throw Refused("The server was changed.")
        return scope ?: throw Refused("Nobody is logged in.")
    }

    /**
     * The rows can be later than the backup. This does not wait for its next run, which may be far
     * away, and nobody waits for this.
     */
    private fun settle(scope: String, account: String) = asking.execute {
        val origin = Server.saved(context) ?: return@execute
        val api = ArcivaApi(origin, WebCookies(context, origin)) { Server.check(context, origin) }
        try {
            library.settle(scope, BackupLog.of(context, origin, account)) { checksums ->
                api.check(checksums).also {
                    // Somebody else may have logged in meanwhile, whose photos these are then.
                    if (api.account() != account) throw IOException("Another account is logged in.")
                }
            }
            settled = scope
        } catch (error: IOException) {
            // The next look at the gallery or the next backup asks again.
            Log.i("Arciva", "The server was not asked about late photos", error.forLog())
        } catch (error: Exception) {
            // Also an answer of something between the phone and the server. The app must go on.
            Log.w("Arciva", "The server could not be asked about late photos", error.forLog())
        }
    }

    @PluginMethod
    fun refresh(call: PluginCall) = answer(call, files) {
        val scope = scope()
        val account = Offline.owner?.account
        val found = library.refresh(scope, account)
        // Once for what an earlier start has left, then only for new rows.
        if (account != null && (found.written || settled != scope)) settle(scope, account)
        JSObject().put("added", found.added).put("gone", found.gone).put("back", found.back).put("replaced", found.replaced)
            .put("left", found.left)
    }

    @PluginMethod
    fun checksum(call: PluginCall) = answer(call, files) {
        val ids = call.getArray("ids") ?: throw Refused("Of which photos?")
        val sums = library.checksum(scope(), (0 until ids.length()).map(ids::getString))
        JSObject().put("ids", JSONObject(sums))
    }

    @PluginMethod
    fun removedInGallery(call: PluginCall) = answer(call, files) {
        JSObject().put("ids", JSONArray(library.removedInGallery(scope())))
    }

    /** Before the interface asks an account about the library without a server. */
    @PluginMethod
    fun findLost(call: PluginCall) = answer(call, files) {
        library.findLost()
        JSObject()
    }

    /** See `LoginMark`. The answer never says which address it was. */
    @PluginMethod
    fun loginMark(call: PluginCall) = answer(call, rows) {
        JSObject().put("mark", LoginMark.of(context, call.getString("email") ?: throw Refused("Whose login?")))
    }

    @PluginMethod
    fun status(call: PluginCall) = answer(call, rows) {
        val scope = library.scope()
        val counts = scope?.let(library.store::counts)
        JSObject().put("version", LibraryDatabase.of(context).readableDatabase.version)
            .put("scope", scope ?: JSONObject.NULL)
            .put("photos", counts?.photos ?: 0).put("waiting", counts?.waiting ?: 0).put("gone", counts?.gone ?: 0)
            .put("broken", LibraryDatabase.broken(context))
    }

    private companion object {
        const val PAUSE_MS = 1_000L
    }
}
