package io.github.jome92.arciva.share

import android.content.Intent
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.pageThread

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

    @PluginMethod
    fun forget(call: PluginCall) = copies.execute {
        photos.forget(call.getArray("keys")?.toList<String>())
        call.resolve()
    }
}
