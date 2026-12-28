package io.github.jome92.arciva.share

import android.content.Intent
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.backup.RuleOwners
import io.github.jome92.arciva.library.Library
import io.github.jome92.arciva.library.Spot
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.pageThread
import org.json.JSONObject

/** Brings photos from the gallery and from other apps to the page that imports them. */
@CapacitorPlugin(name = "ArcivaShare")
class SharePlugin : Plugin() {
    private val photos by lazy { SharedPhotos(context) }

    /** One after another: whoever asks for the photos waits until they are copied. */
    private val copies = pageThread()

    /** How many could not be copied. Only used one after another. */
    private var failed = 0

    @Volatile
    private var hasNew = false

    override fun load() = copies.execute { photos.forgetOld() }

    /** Also comes for the message that has started the app. */
    override fun handleOnNewIntent(intent: Intent) {
        // Whoever opens the app again from the overview has already shared these.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val shared = SharedPhotos.inMessage(context, intent)
        if (shared.isEmpty()) return
        intent.removeExtra(Intent.EXTRA_STREAM)
        hasNew = true
        // Whose photos these are is decided now, and not when the copies are ready.
        val owner = Offline.known(context)
        copies.execute { failed += photos.keep(shared, owner) }
        bridge.triggerWindowJSEvent("arciva:shared")
    }

    override fun handleOnDestroy() = copies.shutdown()

    /** Whether something was shared since the last question. */
    @PluginMethod
    fun hasNew(call: PluginCall) {
        call.resolve(JSObject().put("hasNew", hasNew))
        hasNew = false
    }

    @PluginMethod
    fun photos(call: PluginCall) = copies.execute {
        val waiting = photos.waiting().map { JSObject().put("key", it.key).put("name", it.name).put("type", it.type) }
        call.resolve(JSObject().put("photos", JSArray(waiting)).put("failed", failed))
        // Said once is enough.
        failed = 0
    }

    /** Without a server: puts one into the gallery, and says which file it is there. */
    @PluginMethod
    fun save(call: PluginCall) = copies.execute {
        try {
            val file = photos.save(call.getString("key").orEmpty())
            call.resolve(JSObject().put("volume", file.volume).put("id", file.mediaId))
        } catch (error: SharedPhotos.NotSaved) {
            call.reject(error.message)
        } catch (error: RuntimeException) {
            // Android refuses in many ways, and the copy is still there.
            call.reject("The photo could not be saved.", error)
        }
    }

    /** Brings these files into the library, also if no rule has their album. Answers with their photos. */
    @PluginMethod
    fun add(call: PluginCall) = copies.execute {
        if (Server.saved(context) != null) return@execute call.reject("This only works without a server.")
        val files = call.getArray("files")?.let { all ->
            (0 until all.length()).mapNotNull(all::optJSONObject).map { Spot(it.optString("volume"), it.optLong("id")) }
        }.orEmpty()
        try {
            val found = Library(context).add(RuleOwners.PHONE, null, files.toSet())
            call.resolve(JSObject().put("photos", JSArray(files.map { found[it] ?: JSONObject.NULL })))
        } catch (error: RuntimeException) {
            call.reject("The library cannot be changed.", error)
        }
    }

    @PluginMethod
    fun forget(call: PluginCall) = copies.execute {
        photos.forget(call.getArray("keys")?.toList<String>())
        call.resolve()
    }
}
