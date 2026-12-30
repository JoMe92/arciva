package io.github.jome92.arciva.data

import android.app.usage.NetworkStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.TrafficStats
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import io.github.jome92.arciva.forLog
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

/** The mobile data of this phone: one for the whole app, also while it is closed. */
object PhoneData {
    private const val CORRECT_MS = 10 * 60 * 1000L

    @Volatile
    private var known: MobileData? = null

    /** Told after `MobileData.look` has found something new. */
    @Volatile
    var listener: () -> Unit = {}
    private var correctedAt = 0L

    /** The network that Android has told to be gone, until it tells of the next one. See `networkOf`. */
    @Volatile
    private var lost: Network? = null

    fun of(context: Context): MobileData = known ?: synchronized(this) {
        known ?: open(context.applicationContext).also { known = it }
    }

    private fun open(app: Context): MobileData {
        val connections = app.getSystemService(ConnectivityManager::class.java)
        val uid = Process.myUid()
        val data = MobileData(
            Settings(app),
            { networkNow(connections) },
            {
                val (received, sent) = TrafficStats.getUidRxBytes(uid) to TrafficStats.getUidTxBytes(uid)
                if (received < 0 || sent < 0) -1 else received + sent
            },
            System::currentTimeMillis,
            { YearMonth.now().toString() },
        ) { listener() }
        val main = Handler(Looper.getMainLooper())
        // The end of "for 15 minutes" is no event of Android.
        fun look() {
            data.look()
            data.status().allowed?.until?.let { until ->
                main.postDelayed(::look, (until - System.currentTimeMillis()).coerceAtLeast(0) + 100)
            }
        }
        connections.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                lost = null
            }
            // Always follows `onAvailable`.
            override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
                data.look()
            }
            override fun onLost(network: Network) {
                lost = network
                data.look()
            }
        })
        ContextCompat.registerReceiver(
            app,
            object : BroadcastReceiver() {
                override fun onReceive(context: Context, intent: Intent) {
                    data.look()
                }
            },
            IntentFilter(ConnectivityManager.ACTION_RESTRICT_BACKGROUND_CHANGED),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        allowedLook = ::look
        return data
    }

    private var allowedLook: () -> Unit = {}

    /** Mobile data for a while. Looks again when the time is over. */
    fun allow(context: Context, minutes: Long?, project: String?) {
        of(context).allow(minutes, project)
        allowedLook()
    }

    /** The page is gone, or somebody has logged out: what was allowed there ends. "15 minutes" stay. */
    fun forgetPage(context: Context) = of(context).forgetPage()

    private fun networkNow(connections: ConnectivityManager): NetworkNow {
        // Asked only once: everything below is about the same network.
        val used = connections.activeNetwork
        return networkOf(
            used,
            lost,
            isMetered = used?.let { isMetered(connections, it) },
            saver = connections.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED,
        )
    }

    /** Null if Android does not say it, as for a network that is gone in the meantime. */
    private fun isMetered(connections: ConnectivityManager, network: Network): Boolean? {
        val about = connections.getNetworkCapabilities(network) ?: return null
        // Before Android 9, a VPN does not have this from the network below it. Only Android knows that one.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P && about.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
            return connections.isActiveNetworkMetered
        }
        return !about.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
    }

    /** Compares with the numbers of Android, which come hours late. Takes a moment. */
    fun correct(context: Context) {
        val now = System.currentTimeMillis()
        synchronized(this) {
            if (now - correctedAt in 0 until CORRECT_MS) return
            correctedAt = now
        }
        try {
            val stats = context.getSystemService(NetworkStatsManager::class.java) ?: return
            val start = LocalDate.now().withDayOfMonth(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            var bytes = 0L
            @Suppress("DEPRECATION")
            stats.queryDetailsForUid(ConnectivityManager.TYPE_MOBILE, null, start, now, Process.myUid()).use { found ->
                val bucket = android.app.usage.NetworkStats.Bucket()
                while (found.hasNextBucket()) {
                    found.getNextBucket(bucket)
                    // One that began in the month before counts for that one.
                    if (bucket.startTimeStamp >= start) bytes += bucket.rxBytes + bucket.txBytes
                }
            }
            of(context).correct(bytes)
        } catch (error: Exception) {
            // Some phones refuse it. The own numbers are good enough.
            Log.w("Arciva", "Android does not say how much data was used", error.forLog())
        }
    }

    private class Settings(context: Context) : DataMemory {
        private val kept = context.getSharedPreferences("mobile-data", Context.MODE_PRIVATE)

        private fun number(name: String, usual: Long = 0) = kept.getLong(name, usual)
        private fun keep(name: String, value: Long) {
            if (number(name, Long.MIN_VALUE) != value) kept.edit { putLong(name, value) }
        }

        override var choice: Choice
            get() = Choice.entries.find { it.name == kept.getString("choice", null) } ?: Choice.LISTS
            set(value) = kept.edit { putString("choice", value.name) }
        override var limit: Long
            get() = number("limit", MobileData.USUAL_LIMIT)
            set(value) = keep("limit", value)
        override var month: String
            get() = kept.getString("month", null).orEmpty()
            set(value) = kept.edit { putString("month", value) }
        override var total: Long
            get() = number("total")
            set(value) = keep("total", value)
        override var pictures: Long
            get() = number("pictures")
            set(value) = keep("pictures", value)
        override var uploads: Long
            get() = number("uploads")
            set(value) = keep("uploads", value)
        override var counted: Long
            get() = number("counted")
            set(value) = keep("counted", value)
        override var wasMetered: Boolean
            get() = kept.getBoolean("metered", false)
            set(value) {
                if (wasMetered != value) kept.edit { putBoolean("metered", value) }
            }
    }
}
