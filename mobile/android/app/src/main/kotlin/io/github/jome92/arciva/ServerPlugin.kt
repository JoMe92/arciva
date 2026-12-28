package io.github.jome92.arciva

import android.content.Intent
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
    // Plugins are called on a thread of their own, so waiting for the network is fine.
    @PluginMethod
    fun connect(call: PluginCall) {
        val candidates = ServerAddress.candidates(call.getString("address").orEmpty())
        if (candidates.isEmpty()) return call.reject("This is no address of a server.")
        val errors = mutableListOf<IOException>()
        for (candidate in candidates) {
            try {
                val found = Server.find(candidate)
                Server.save(context, found.origin, found.identity)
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

    /** Back to choosing a server. Nothing on the server changes. */
    @PluginMethod
    fun disconnect(call: PluginCall) {
        // The photos are for this server. Another one gets them only if the user wants it.
        // The rules stay, and wait until the user confirms them.
        BackupSettings(context).disconnect()
        BackupSettings(context).forgetImports()
        Server.save(context, null)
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
}
