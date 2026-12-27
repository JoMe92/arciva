package io.github.jome92.arciva.library

import android.database.sqlite.SQLiteCantOpenDatabaseException
import android.database.sqlite.SQLiteDiskIOException
import android.database.sqlite.SQLiteException
import android.database.sqlite.SQLiteFullException
import android.os.Handler
import android.os.Looper
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.offline.Offline
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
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
    private val rows = Executors.newSingleThreadExecutor()
    private val files = Executors.newSingleThreadExecutor()
    private val later = Handler(Looper.getMainLooper())
    private val told = AtomicBoolean(false)

    /** The library whose old rows were compared with the backup since the app was opened. */
    private var caughtUp: String? = null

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

    override fun load() {
        LibraryEvents.listeners += listener
    }

    override fun handleOnDestroy() {
        LibraryEvents.listeners -= listener
        later.removeCallbacksAndMessages(null)
        rows.shutdown()
        files.shutdown()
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

    private fun scope() = library.scope() ?: throw Refused("Nobody is logged in.")

    /** The rows can be later than the backup, which asks the server about them. */
    private fun catchUp(scope: String, account: String?) {
        val origin = Server.saved(context) ?: return
        if (library.catchUp(scope, BackupLog.of(context, origin, account ?: return))) BackupSchedule.run(context)
    }

    @PluginMethod
    fun refresh(call: PluginCall) = answer(call, files) {
        val scope = scope()
        val account = Offline.owner?.account
        val found = library.refresh(scope, account)
        // Once for what an earlier start has left, then only for new rows.
        if (found.added > 0 || caughtUp != scope) catchUp(scope, account)
        caughtUp = scope
        JSObject().put("added", found.added).put("gone", found.gone).put("back", found.back).put("replaced", found.replaced)
            .put("left", found.left)
    }

    @PluginMethod
    fun checksum(call: PluginCall) = answer(call, files) {
        val ids = call.getArray("ids") ?: throw Refused("Of which photos?")
        val sums = library.checksum(scope(), (0 until ids.length()).map(ids::getString))
        JSObject().put("ids", JSONObject(sums))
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
