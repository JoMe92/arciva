package io.github.jome92.arciva.offline

import androidx.work.ExistingWorkPolicy
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.card.CardSettings
import io.github.jome92.arciva.card.CardWorker
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Lets the interface say whose photos are kept on this phone, and which projects. */
@CapacitorPlugin(name = "ArcivaOffline")
class OfflinePlugin : Plugin() {
    private val loading = Executors.newFixedThreadPool(3)
    private val refreshing = Executors.newSingleThreadExecutor()

    /** Pictures of each project that are still to be loaded. */
    private val waiting = ConcurrentHashMap<String, Set<String>>()

    private fun store() = Offline.owner?.let { owner -> owner.account?.let(owner::store) }

    @PluginMethod
    fun status(call: PluginCall) = call.resolve(status())

    private fun status(): JSObject {
        val store = store()
        val projects = store?.keptProjects().orEmpty().map { project ->
            val (wanted, here) = store!!.keptPictures(project)
            JSObject().put("id", project).put("pictures", wanted).put("here", here)
                .put("running", waiting[project]?.isNotEmpty() == true)
        }
        return JSObject().put("connected", Offline.server?.connected ?: true).put("projects", JSArray(projects))
    }

    /** Those of the addresses that can be shown without a connection. */
    @PluginMethod
    fun has(call: PluginCall) {
        val paths = call.getArray("paths")?.toList<String>().orEmpty()
        call.resolve(JSObject().put("here", JSArray(paths.filter { Offline.server?.has(it) == true })))
    }

    /** Somebody has logged in. */
    @PluginMethod
    fun use(call: PluginCall) {
        Offline.owner?.account = call.getString("account")
        lookWhoIsThere()
        call.resolve()
    }

    /** Somebody has logged out. Whoever comes next does not find anything here. */
    @PluginMethod
    fun clear(call: PluginCall) {
        waiting.clear()
        Offline.server?.clear()
        lookWhoIsThere()
        call.resolve()
    }

    /**
     * The backup and the import of a card look only at their start who is logged in. Without a
     * new start, they would send the photos to whoever logs in next.
     */
    private fun lookWhoIsThere() {
        BackupSchedule.run(context, policy = ExistingWorkPolicy.REPLACE)
        val card = CardSettings(context)
        if (card.current != null && !card.finished) CardWorker.start(context)
    }

    /** Loads a project, so that it can be shown and edited without a connection. */
    @PluginMethod
    fun keep(call: PluginCall) {
        val project = call.getString("project") ?: return call.reject("Which project?")
        val store = store() ?: return call.reject("Nobody is logged in.")
        val lists = call.getArray("lists")?.toList<String>().orEmpty()
        val pictures = call.getArray("pictures")?.toList<String>().orEmpty().distinct()
        store.setKept(project, pictures)
        val missing = pictures.filter { store.find(AnswerStore.Kind.PICTURE, it) == null }
        waiting[project] = ConcurrentHashMap.newKeySet<String>().apply { addAll(missing) }
        for (path in lists + missing) loading.execute { load(project, path) }
        call.resolve(status())
    }

    private fun load(project: String, path: String) {
        val open = waiting[project] ?: return
        try {
            if (context.filesDir.usableSpace > AnswerStore.LEAST_SPACE) Offline.server?.load(path)
        } catch (_: IOException) {
            // The interface asks again when the project is opened the next time.
        } finally {
            (open as MutableSet).remove(path)
        }
    }

    @PluginMethod
    fun forget(call: PluginCall) {
        val project = call.getString("project") ?: return call.reject("Which project?")
        waiting.remove(project)
        store()?.setKept(project, null)
        call.resolve(status())
    }

    /** After a change of the user, what is kept is not up to date any more. */
    @PluginMethod
    fun refresh(call: PluginCall) {
        val prefix = call.getString("prefix") ?: return call.reject("Of what?")
        refreshing.execute {
            try {
                Offline.server?.refresh(prefix)
            } catch (_: IOException) {
                // The next visit with a connection brings it.
            }
        }
        call.resolve()
    }
}
