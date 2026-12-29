package io.github.jome92.arciva

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.ParcelFileDescriptor
import androidx.test.platform.app.InstrumentationRegistry

/** Changes what Android thinks of the Wi-Fi of the emulator. */
object TestWifi {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val connections =
        instrumentation.targetContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

    fun shell(command: String): String =
        ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand(command))
            .reader().use { it.readText() }

    private fun now() = connections.getNetworkCapabilities(connections.activeNetwork)

    fun waitUntil(what: String, seconds: Int = 90, isSo: (NetworkCapabilities) -> Boolean) {
        val end = System.currentTimeMillis() + seconds * 1_000
        while (System.currentTimeMillis() < end) {
            if (now()?.let(isSo) == true) return
            Thread.sleep(250)
        }
        throw AssertionError("The network is not $what: ${now()}")
    }

    /** Android begins no such work before that, and a new emulator needs a while. */
    fun waitUntilReady() = waitUntil("ready", seconds = 180) { it.isUsual() }

    private fun NetworkCapabilities.isUsual() = hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
        hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) && isFree()

    private fun NetworkCapabilities.isFree() = hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)

    /**
     * With a server for names that nobody has, Android finds no internet, as behind a filter for
     * names. Addresses of numbers go on working. Mobile data would take the place of the Wi-Fi.
     */
    fun unchecked(test: () -> Unit) {
        waitUntil("ready") { it.isUsual() }
        try {
            shell("svc data disable")
            shell("settings put global private_dns_specifier arciva-check.invalid")
            shell("settings put global private_dns_mode hostname")
            waitUntil("unchecked") { !it.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) && it.isFree() }
            test()
        } finally {
            shell("settings put global private_dns_mode opportunistic")
            shell("settings delete global private_dns_specifier")
            shell("svc data enable")
            waitUntil("as before") { it.isUsual() }
        }
    }

    /** Neither Wi-Fi nor mobile data. A server on the phone itself could still answer. */
    fun none(test: () -> Unit) {
        waitUntil("ready") { it.isUsual() }
        try {
            shell("svc data disable")
            shell("svc wifi disable")
            val end = System.currentTimeMillis() + 60_000
            while (connections.activeNetwork != null && System.currentTimeMillis() < end) Thread.sleep(250)
            if (connections.activeNetwork != null) throw AssertionError("There is still a network: ${now()}")
            test()
        } finally {
            shell("svc wifi enable")
            shell("svc data enable")
            waitUntil("as before") { it.isUsual() }
        }
    }

    /** As if the user had said that this Wi-Fi costs money. */
    fun metered(test: () -> Unit) {
        fun set(value: String, isSo: (NetworkCapabilities) -> Boolean) {
            shell("cmd netpolicy set metered-network AndroidWifi $value")
            shell("svc wifi disable")
            Thread.sleep(2_000)
            shell("svc wifi enable")
            waitUntil("metered: $value") { it.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) && isSo(it) }
        }
        try {
            set("true") { !it.isFree() }
            test()
        } finally {
            set("undefined") { it.isFree() }
        }
    }
}
