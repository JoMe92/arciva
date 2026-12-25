package io.github.jome92.arciva.lock

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.MainActivity

/** Lets the interface turn the lock of the app on and off. */
@CapacitorPlugin(name = "ArcivaLock")
class LockPlugin : Plugin() {
    private val lock get() = (activity as MainActivity).lock

    @PluginMethod
    fun status(call: PluginCall) = call.resolve(
        JSObject().put("possible", lock?.isPossible == true).put("enabled", lock?.isOn == true),
    )

    @PluginMethod
    fun change(call: PluginCall) {
        val enabled = call.getBoolean("enabled") ?: return call.reject("Unknown value")
        activity.runOnUiThread {
            val lock = lock
            if (lock?.isPossible != true) return@runOnUiThread call.reject("This phone has no screen lock.")
            // Also after the user has refused: then nothing has changed.
            lock.change(enabled) { status(call) }
        }
    }
}
