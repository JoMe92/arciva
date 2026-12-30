package io.github.jome92.arciva

import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.download.Downloads
import io.github.jome92.arciva.offline.Offline
import java.io.IOException
import javax.net.ssl.SSLException

/** Lets the interface choose the server. */
@CapacitorPlugin(name = "ArcivaServer")
class ServerPlugin : Plugin() {
    private var requests: ServerRequests? = null

    override fun handleOnStart() {
        requests?.showPreviews(true)
    }

    override fun handleOnStop() {
        // The same page can return. Failing an <img> here would leave a broken tile on resume.
        requests?.showPreviews(false)
    }

    override fun handleOnDestroy() {
        requests?.stopPreviews()
        requests = null
    }

    /**
     * Here and not in `MainActivity`: Capacitor loads the first page right after its plugins, and
     * that page would sometimes come past `ServerRequests`.
     */
    override fun load() {
        bridge.webViewClient = ServerRequests(bridge).also { requests = it }
        // Also for what does not come to `ServerRequests`. Only a new WebView holds back a WebSocket
        // with it, so the page may not open one either, see `ServerRequests.ONLY_HERE`.
        bridge.webView.settings.blockNetworkLoads = Server.saved(context) == null
        if (Server.saved(context) == null) WayOut.close() else WayOut.open()
        // Otherwise the services of Google Play look up each address of the page, in the name of the app.
        // There is nothing to warn of: without a server, the WebView only shows files of the app.
        bridge.webView.settings.safeBrowsingEnabled = Server.saved(context) != null
        MovedSettings.install(bridge.webView, Server.saved(context) ?: Server.NONE, Server.moved(context))
    }

    // Plugins are called on a thread of their own, so waiting for the network is fine.
    @PluginMethod
    fun connect(call: PluginCall) {
        if (Server.isParked(context)) return call.reject("The server was changed.")
        if (!Server.canConnect(context)) return call.reject("This app works only on this phone.")
        val candidates = ServerAddress.candidates(call.getString("address").orEmpty())
        if (candidates.isEmpty()) return call.reject("This is no address of a server.")
        val errors = mutableListOf<IOException>()
        for (candidate in candidates) {
            try {
                val found = Server.find(candidate)
                Server.save(context, found.origin, found.identity, MovedSettings.pack(call.getObject("settings")))
                call.resolve()
                return openAgain()
            } catch (error: IOException) {
                errors += error
            }
        }
        call.reject(
            when {
                errors.any { it is Server.NotArciva || it is Server.OtherServer } -> "There is a server, but no Arciva at this address."
                // Without HTTPS there is no answer to HTTPS either, so this says more only if it was asked for.
                errors.all { it is SSLException } ->
                    "The certificate of this server is not trusted. Install it on this device first."
                else -> "No server answers at this address. Is this device in the same network?"
            },
        )
    }

    /**
     * What the interface shows while there is no server: the library of this phone, or the form for the
     * address. With a server, `before` says that the library of this phone is what comes without it.
     */
    @PluginMethod
    fun state(call: PluginCall) = call.resolve(
        JSObject().put("alone", Server.isAlone(context)).put("before", Server.wasAlone(context))
            .put("canConnect", Server.canConnect(context)).put("parked", Server.isParked(context))
            .put("canSwitch", Server.canSwitch(context)),
    )

    /** Reopen at the other address without contacting the server, ending the login or moving photos. */
    @PluginMethod
    fun switchLibrary(call: PluginCall) {
        val phone = call.getBoolean("phone") ?: return call.reject("Choose a library.")
        if (phone && !WayOut.canClose) return call.reject(TOO_OLD)
        val moved = MovedSettings.pack(call.getObject("settings"))
        if (phone) {
            try {
                WebCookies.save()
            } catch (_: RuntimeException) {
                return call.reject("The library could not be changed.")
            }
        }
        if (!Offline.switchLibrary(context, phone, moved)) return call.reject("The library could not be changed.")
        BackupSchedule.update(context)
        call.resolve()
        openAgain()
    }

    /** From now on, the app works without a server. The page asks for `state` again. */
    @PluginMethod
    fun startAlone(call: PluginCall) {
        if (Server.canSwitch(context)) return call.reject("This app is connected with a server.")
        if (!WayOut.canClose) return call.reject(TOO_OLD)
        Server.startAlone(context)
        call.resolve()
    }

    /** Back to choosing a server, or with `alone` to the library of this phone. Nothing on the server changes. */
    @PluginMethod
    fun disconnect(call: PluginCall) {
        if (Server.isParked(context)) return call.reject("The server was changed.")
        if (call.getBoolean("alone") == true && !WayOut.canClose) return call.reject(TOO_OLD)
        // The photos are for this server. Another one gets them only if the user wants it.
        // The rules stay, and wait until the user confirms them.
        BackupSettings(context).disconnect()
        BackupSettings(context).forgetImports()
        val moved = MovedSettings.pack(call.getObject("settings"))
        Server.save(context, null, moved = moved, alone = call.getBoolean("alone") == true)
        BackupSchedule.update(context)
        Offline.leaveServer(context)
        Downloads.endOthers(context, null)
        call.resolve()
        openAgain()
    }

    /** The address of the interface belongs to the server, so it starts anew. */
    private fun openAgain() {
        val intent = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        activity.runOnUiThread { context.startActivity(intent) }
    }

    private companion object {
        const val TOO_OLD = "Android System WebView is too old for this. Update it first."
    }
}
