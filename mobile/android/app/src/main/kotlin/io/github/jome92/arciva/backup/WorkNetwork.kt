package io.github.jome92.arciva.backup

import android.app.job.JobInfo
import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.work.Constraints
import androidx.work.NetworkType
import io.github.jome92.arciva.Server

/** The network that Android has to offer before some work begins. If it is gone, the work stops. */
enum class WorkNetwork(private val job: Int, private val work: NetworkType) {
    NONE(JobInfo.NETWORK_TYPE_NONE, NetworkType.NOT_REQUIRED),
    ANY(JobInfo.NETWORK_TYPE_ANY, NetworkType.CONNECTED),

    /** Not metered, and Android has reached the internet through it. */
    FREE_CHECKED(JobInfo.NETWORK_TYPE_UNMETERED, NetworkType.UNMETERED),

    /**
     * Not metered. A server at home can be there without the internet, or behind a filter for names
     * that stops the check of Android. Before Android 9, this is the same as [FREE_CHECKED].
     */
    FREE(JobInfo.NETWORK_TYPE_UNMETERED, NetworkType.UNMETERED),
    ;

    private val isUnchecked get() = this == FREE && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P

    fun addTo(builder: JobInfo.Builder): JobInfo.Builder =
        if (isUnchecked) builder.setRequiredNetwork(freeRequest()) else builder.setRequiredNetworkType(job)

    fun constraints(): Constraints = Constraints.Builder().run {
        if (isUnchecked) setRequiredNetworkRequest(freeRequest(), work) else setRequiredNetworkType(work)
        build()
    }

    companion object {
        /** For work that sends everything. A server that cannot show who it is gets nothing without the check. */
        fun forAll(context: Context) = if (Server.isKnown(context)) FREE else FREE_CHECKED

        /** What Android asks for with "not metered", only without the check. So a VPN counts as before. */
        @RequiresApi(Build.VERSION_CODES.P)
        internal fun freeRequest(): NetworkRequest {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val usual = JobInfo.Builder(0, ComponentName("none", "none"))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED).build().requiredNetwork
                return NetworkRequest.Builder(usual!!).removeCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED).build()
            }
            return NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .addCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
                // Every new request has it, but not the usual condition of Android.
                .removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
                .build()
        }
    }
}

/** What Android says about a network. */
data class NetworkSeen(
    val isFree: Boolean,
    val isChecked: Boolean,
    val isWifi: Boolean = true,
    /** It wants a login on a page of its own first, as in a hotel. */
    val wantsLogin: Boolean = false,
)

/** Why photos wait although there is Wi-Fi. */
object UncheckedWifi {
    /** Android finds no internet, and before Android 9, nothing begins then. */
    const val NO_INTERNET = "no-internet"

    /** The same, and the server is too old to show who it is. */
    const val UNKNOWN_SERVER = "unknown-server"

    /** Android finds no internet in the Wi-Fi, and uses mobile data instead. */
    const val NOT_USED = "wifi-not-used"

    /** `used` is the network of the app, `others` are those that Android keeps besides. */
    fun reason(used: NetworkSeen?, others: List<NetworkSeen>, knowsServer: Boolean, sdk: Int): String? = when {
        used?.isFree == true && used.isChecked -> null
        used?.isFree == true && sdk < Build.VERSION_CODES.P -> NO_INTERNET
        used?.isFree == true -> if (knowsServer) null else UNKNOWN_SERVER
        others.any { it.isWifi && it.isFree && !it.isChecked && !it.wantsLogin } -> NOT_USED
        else -> null
    }

    fun reason(context: Context): String? {
        val connections = context.getSystemService(ConnectivityManager::class.java) ?: return null
        val used = connections.activeNetwork
        // Without a callback, there is no other way to see the networks that are not used.
        @Suppress("DEPRECATION")
        val others = connections.allNetworks.filter { it != used }
        return reason(
            used?.let { seen(connections, it) }, others.mapNotNull { seen(connections, it) },
            Server.isKnown(context), Build.VERSION.SDK_INT,
        )
    }

    /** Whether Android has not found the internet in the network of the app, or does not say so. */
    fun isUnchecked(context: Context): Boolean {
        val connections = context.getSystemService(ConnectivityManager::class.java)
        return connections?.activeNetwork?.let { seen(connections, it) }?.isChecked != true
    }

    private fun seen(connections: ConnectivityManager, network: android.net.Network) =
        connections.getNetworkCapabilities(network)?.run {
            NetworkSeen(
                isFree = hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED),
                isChecked = hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED),
                isWifi = hasTransport(NetworkCapabilities.TRANSPORT_WIFI),
                wantsLogin = hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL),
            )
        }
}
