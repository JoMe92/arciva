package io.github.jome92.arciva.offline

import androidx.work.ExistingWorkPolicy
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.card.CardSettings
import io.github.jome92.arciva.card.CardWorker
import io.github.jome92.arciva.data.Choice
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.data.State
import io.github.jome92.arciva.download.Downloads
import io.github.jome92.arciva.number
import io.github.jome92.arciva.pageClock
import io.github.jome92.arciva.pageThread
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import org.json.JSONObject

/** Lets the interface say whose photos are kept on this phone, and which projects. */
@CapacitorPlugin(name = "ArcivaOffline")
class OfflinePlugin : Plugin() {
    private val loading = pageThread(3)
    private val refreshing = pageThread()

    /** Pictures of each project that are still to be loaded. */
    private val waiting = ConcurrentHashMap<String, Set<String>>()

    /** Of `waiting`: pictures that wait until the network costs nothing. */
    private val held = ConcurrentLinkedQueue<Pair<String, String>>()

    /** For what the user waits for, and for questions about many files. */
    private val asked = pageThread(4)
    private val events = pageClock()
    private val arrived = ConcurrentHashMap.newKeySet<String>()
    private val isPlanned = AtomicBoolean(false)
    /** So that an older state never arrives after a newer one. */
    private val telling = Any()

    private val onData: () -> Unit = { tell() }
    private val onPicture: (String) -> Unit = { path ->
        arrived += path
        if (isPlanned.compareAndSet(false, true)) events.schedule(::tellPictures, 1, TimeUnit.SECONDS)
    }

    override fun load() {
        // What was allowed for a page counts no longer than the page.
        PhoneData.forgetPage(context)
        PhoneData.listener = onData
        Offline.onPicture = onPicture
        asked.execute { PhoneData.correct(context) }
    }

    override fun handleOnDestroy() {
        Offline.pageIsGone()
        // Android may close a page only after the next one is there, which listens now.
        if (PhoneData.listener === onData) PhoneData.listener = {}
        if (Offline.onPicture === onPicture) Offline.onPicture = {}
        listOf(loading, refreshing, asked, events).forEach { it.shutdownNow() }
    }

    /** The connection, a setting or the network has changed. */
    private fun tell() {
        val status = synchronized(telling) {
            status().also {
                // Each time: nobody knows here what the page has heard, and it notices what is new.
                bridge.triggerWindowJSEvent("arciva:connection", "{connected: ${it.getBoolean("connected")}}")
            }
        }
        // The network is back, but only the server can say that it is there.
        val server = Offline.server
        if (server?.connected == false && PhoneData.of(context).status().state != State.NONE) {
            asked.execute(server::lookAgain)
        }
        bridge.triggerWindowJSEvent("arciva:data", JSONObject().put("data", status.get("data")).toString())
        if (!mayFill()) return
        while (true) {
            val (project, path) = held.poll() ?: return
            loading.execute { load(project, path) }
        }
    }

    private fun mayFill() = PhoneData.of(context).mayFill

    private fun tellPictures() {
        isPlanned.set(false)
        val paths = arrived.toList()
        arrived.removeAll(paths.toSet())
        bridge.triggerWindowJSEvent("arciva:pictures", JSONObject().put("paths", JSArray(paths)).toString())
    }

    private fun store() = Offline.owner?.let { owner -> owner.account?.let(owner::store) }

    @PluginMethod
    fun status(call: PluginCall) = call.resolve(status())

    private fun status(): JSObject {
        val store = store()
        val projects = store?.keptProjects().orEmpty().map { project ->
            val (wanted, here) = store!!.keptPictures(project)
            JSObject().put("id", project).put("pictures", wanted).put("here", here)
                .put("running", waiting[project]?.isNotEmpty() == true)
                .put("waits", held.any { it.first == project })
                .put("small", store.isKeptSmall(project))
        }
        val data = PhoneData.of(context).status()
        val server = Offline.server
        // Any network counts, also one in which Android finds no internet: the server can be there.
        if (!data.network.connected) server?.networkIsGone()
        // Without a server, there is no connection that could be missing.
        val answers = server?.connected ?: true
        val isForbidden = server != null && data.reason == "choice"
        val (state, reason) = if (answers || isForbidden) data.state to data.reason else State.NONE to "no-connection"
        return JSObject().put("connected", answers && !isForbidden).put("projects", JSArray(projects)).put(
            "data",
            JSObject()
                .put("network", if (!data.network.connected) "none" else if (data.network.metered) "metered" else "free")
                .put("saver", data.network.saver)
                .put("choice", data.choice.name.lowercase()).put("limitBytes", data.limit)
                .put("state", state.name.lowercase()).put("reason", reason ?: JSONObject.NULL)
                .put(
                    "used",
                    JSObject().put("total", data.total).put("pictures", data.pictures).put("uploads", data.uploads),
                )
                .put(
                    "allowed",
                    data.allowed?.let {
                        JSObject().put("until", it.until ?: JSONObject.NULL).put("project", it.project ?: JSONObject.NULL)
                    } ?: JSONObject.NULL,
                ),
        )
    }

    /** What the user allows with mobile data. */
    @PluginMethod
    fun setData(call: PluginCall) {
        val choice = Choice.entries.find { it.name.equals(call.getString("choice"), ignoreCase = true) }
            ?: return call.reject("There is no such choice.")
        PhoneData.of(context).choose(choice, call.data.number("limitBytes"))
        // Rules that may use mobile data may have waited for it.
        BackupSchedule.run(context)
        // So may the import of a card.
        val card = CardSettings(context)
        if (card.current?.copy == false && !card.finished && card.problem in HOLDS) CardWorker.start(context)
        call.resolve(status())
    }

    /** Mobile data for a while. */
    @PluginMethod
    fun allow(call: PluginCall) {
        PhoneData.allow(context, call.getInt("minutes")?.toLong(), call.getString("project"))
        call.resolve(status())
    }

    /** Before something large that the interface loads or sends itself. */
    @PluginMethod
    fun may(call: PluginCall) {
        val (allowed, reason) = PhoneData.of(context).may(call.data.number("bytes"))
        call.resolve(JSObject().put("allowed", allowed).put("reason", reason ?: JSONObject.NULL))
    }

    /** The user has said yes to one action. It names the addresses that belong to it. */
    @PluginMethod
    fun permit(call: PluginCall) {
        val paths = call.getArray("paths")?.toList<String>().orEmpty()
        call.resolve(JSObject().put("id", PhoneData.of(context).permits.add(paths, call.getBoolean("once") == true)))
    }

    /** The action is over. */
    @PluginMethod
    fun release(call: PluginCall) {
        PhoneData.of(context).permits.end(call.getString("id"))
        call.resolve()
    }

    /** The photos that have a picture on this phone, and how many of them each known project has. */
    @PluginMethod
    fun photos(call: PluginCall) = asked.execute {
        val store = store()
        val here = store?.photos().orEmpty()
        val projects = JSObject()
        for (path in store?.lists().orEmpty()) {
            val project = PROJECT_PHOTOS.matchEntire(path)?.groupValues?.get(1) ?: continue
            val list = store?.find(AnswerStore.Kind.LIST, path) ?: continue
            try {
                val text = list.open().use { it.reader().readText() }
                val number = IDS.findAll(text).map { it.groupValues[1] }.toSet().count { it in here }
                projects.put(project, maxOf(number, projects.optInt(project)))
            } catch (_: IOException) {
                // It has just been replaced by a newer one.
            }
        }
        call.resolve(JSObject().put("ids", JSArray(here)).put("projects", projects))
    }

    /**
     * Pictures that the user asks for, also if they cost mobile data. The amount of the month ends it
     * on the way. If it was used up before, the user has seen that and wants them all the same.
     */
    @PluginMethod
    fun load(call: PluginCall) {
        val paths = call.getArray("paths")?.toList<String>().orEmpty().distinct().take(MOST_PATHS)
        val left = AtomicInteger(paths.size)
        val data = PhoneData.of(context)
        val work = AskedPictures(data, { context.filesDir.usableSpace }) { Offline.server?.load(it, asked = true) == true }
        fun answer() {
            // Says at once that the month is used up, if this has done it.
            data.look()
            call.resolve(
                JSObject().put("loaded", work.loaded).put("failed", work.failed)
                    .put("skipped", paths.size - work.loaded - work.failed).put("full", work.isFull),
            )
        }
        if (paths.isEmpty()) return answer()
        for (path in paths) {
            asked.execute {
                try {
                    work.load(path)
                } finally {
                    if (left.decrementAndGet() == 0) answer()
                }
            }
        }
    }

    /** Those of the addresses that can be shown without a connection. */
    @PluginMethod
    fun has(call: PluginCall) {
        val paths = call.getArray("paths")?.toList<String>().orEmpty()
        asked.execute { call.resolve(JSObject().put("here", JSArray(paths.filter { Offline.server?.has(it) == true }))) }
    }

    /** Somebody has logged in. */
    @PluginMethod
    fun use(call: PluginCall) {
        if (Server.isParked(context)) return call.reject("The server was changed.")
        WebCookies.save()
        Offline.owner?.account = call.getString("account")
        lookWhoIsThere()
        call.resolve()
    }

    /**
     * With `value`, whether somebody has just tapped on "Log out". Answers whether an earlier logout
     * broke off, so that the login still has to be ended on the server.
     */
    @PluginMethod
    fun leaving(call: PluginCall) {
        // A logout interrupted on the cloud page must be completed there, never by the phone.
        if (Server.isParked(context)) return call.resolve(JSObject().put("leaving", false))
        when (call.getBoolean("value")) {
            true -> Offline.beginLogout(context)
            false -> Offline.cancelLogout(context)
            null -> Unit
        }
        call.resolve(JSObject().put("leaving", Offline.isLoggingOut(context)))
    }

    /** Somebody has logged out. Whoever comes next does not find anything here. */
    @PluginMethod
    fun clear(call: PluginCall) {
        if (Server.isParked(context)) return call.reject("The server was changed.")
        waiting.clear()
        held.clear()
        // Before the mark of the logout goes.
        WebCookies.save()
        Offline.leave(context)
        lookWhoIsThere()
        call.resolve()
    }

    /**
     * The backup and the import of a card look only at their start who is logged in. Without a
     * new start, they would send the photos to whoever logs in next. A download ends with its login.
     */
    private fun lookWhoIsThere() {
        Downloads.endOthers(context, Offline.account(context))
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
        store.setKept(project, pictures, call.getBoolean("small") == true)
        held.removeAll { it.first == project }
        val missing = pictures.filter { store.find(AnswerStore.Kind.PICTURE, it) == null }
        waiting[project] = ConcurrentHashMap.newKeySet<String>().apply { addAll(missing) }
        for (path in lists + missing) loading.execute { load(project, path) }
        call.resolve(status())
    }

    private fun load(project: String, path: String) {
        val open = waiting[project] ?: return
        if (AnswerStore.Kind.PICTURE == OfflineServer.kindOf(path) && !mayFill()) {
            held += project to path
            return
        }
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
        held.removeAll { it.first == project }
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

    private companion object {
        /** Why an import of a card waits for another network or for the user. */
        val HOLDS = setOf("wifi", "month", "choice")

        /** One question of the interface is about one screen or one project. */
        const val MOST_PATHS = 1_000
        val PROJECT_PHOTOS = Regex("/v1/projects/([0-9a-f-]{36})/assets(\\?.*)?")

        /** As the lists of the server name their photos. */
        val IDS = Regex("\"(?:id|asset_id)\": ?\"([0-9a-f-]{36})\"")
    }
}
