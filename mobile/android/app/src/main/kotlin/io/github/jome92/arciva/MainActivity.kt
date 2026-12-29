package io.github.jome92.arciva

import android.Manifest
import android.app.DownloadManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.webkit.URLUtil
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.app.ActivityCompat
import com.getcapacitor.Bridge
import com.getcapacitor.BridgeActivity
import com.getcapacitor.CapConfig
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.backup.BackupPlugin
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.backup.LongWorker
import io.github.jome92.arciva.card.CardPlugin
import io.github.jome92.arciva.card.CardWorker
import io.github.jome92.arciva.data.MobileData
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.download.Downloads
import io.github.jome92.arciva.library.LibraryPlugin
import io.github.jome92.arciva.lock.AppLock
import io.github.jome92.arciva.lock.LockPlugin
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.offline.OfflinePlugin
import io.github.jome92.arciva.phone.PhonePlugin
import io.github.jome92.arciva.share.SharePlugin
import org.json.JSONObject

class MainActivity : BridgeActivity() {
    /** Missing until there is a page to lock. */
    var lock: AppLock? = null
        private set

    override fun onCreate(savedInstanceState: Bundle?) {
        // Before the backup is planned below: its notification shows how far it is.
        LongWorker.isOpen(this)
        CardWorker.goOnWhileOpen(this)
        enableEdgeToEdge()
        // A grid asks for more pictures at once than the 5 connections that Android keeps open.
        System.setProperty("http.maxConnections", "16")
        val server = Server.saved(this)
        val (scheme, host) = (server ?: Server.NONE).split("://")
        config = CapConfig.Builder(this)
            .setAndroidScheme(scheme)
            .setHostname(host)
            .setHTML5mode(true)
            // On by default, also in a release. The log of the phone gets no contents, see `forLog`.
            .setLoggingEnabled(false)
            // The list of devices then says that this is the app, see `devices.py`.
            .setAppendedUserAgentString("ArcivaApp")
            // The WebView does not always tell the page about the system bars, and the clock would
            // cover it. So the app sets them as `--safe-area-inset-top` and so on, see `index.css`.
            // The plugin for cookies would add those of the page to each request of the whole app. The app
            // does that itself, and only after it has checked the server.
            .setPluginsConfiguration(
                JSONObject(
                    """{
                        "SystemBars": {"insetsHandling": "css", "initialViewportFitValueHint": "cover"},
                        "CapacitorCookies": {"disabled": true}
                    }""",
                ),
            )
            .create()
        registerPlugins(PLUGINS)
        super.onCreate(savedInstanceState)
        // Only missing if no WebView is installed.
        val bridge = bridge ?: return
        allowOnly(bridge, PLUGINS.mapNotNull { it.getAnnotation(CapacitorPlugin::class.java)?.name } + "SystemBars")
        // The plugin tells the page, together with what mobile data allows.
        Offline.open(this, server) { PhoneData.listener() }
        lock = AppLock(this, bridge.webView)
        bridge.webView.setDownloadListener { url, _, disposition, type, length ->
            download(url, disposition, type, length.takeIf { it > 0 })
        }
        // While the app is open, Android lets a long backup run without a break.
        BackupSchedule.update(this)
        BackupSchedule.run(this)
        onBackPressedDispatcher.addCallback(this) {
            // Behind the lock, nobody sees which page comes next.
            if (lock?.isLocked == true) moveTaskToBack(true) else goBack(bridge.webView)
        }
    }

    override fun onStart() {
        super.onStart()
        LongWorker.isOpen(this)
        BackupSchedule.isOpened(applicationContext)
        CardWorker.goOnWhileOpen(this)
    }

    override fun onStop() {
        LongWorker.isClosed(this)
        super.onStop()
    }

    override fun onDestroy() {
        LongWorker.isClosed(this)
        super.onDestroy()
    }

    /**
     * Capacitor brings plugins of its own that the interface does not use. A script that somebody
     * smuggled into the page could send photos to any server with them, or replace the interface.
     */
    private fun allowOnly(bridge: Bridge, plugins: List<String>) {
        val usual = bridge.getCallInterceptor("message") ?: return
        val parked = Server.isParked(this)
        bridge.registerInterceptor("message") { call ->
            // Until the activity closes, the old page must not act for the new library.
            val allowed = parked == Server.isParked(this) && call.optString("pluginId") in plugins
            usual.intercept(if (allowed) call else call.put("pluginId", ""))
        }
    }

    /** The page first closes a dialog or ends a selection, see `back.ts`. */
    private fun goBack(page: WebView) = page.evaluateJavascript(ASK_FOR_BACK) { mayLeave ->
        if (mayLeave == "false") return@evaluateJavascript
        if (page.canGoBack()) page.goBack() else moveTaskToBack(true)
    }

    /**
     * Files of the server, such as all originals at once. The system downloads them, also when the
     * app is closed. All downloads come here, so here is the question about mobile data as well.
     * Without HTTPS, the app does it itself: the system would not ask who the server is.
     */
    private fun download(url: String, disposition: String?, type: String?, bytes: Long?) {
        if (!URLUtil.isNetworkUrl(url) || Server.saved(this) == null) return
        val isOwn = ServerAddress.origin(url) == Server.saved(this) && url.startsWith("http:", ignoreCase = true)
        val decision = PhoneData.of(this).download(Uri.parse(url).path.orEmpty(), bytes, isOwn)
        if (decision == MobileData.Download.ASK) {
            val question = JSONObject().put("url", url).put("bytes", bytes ?: JSONObject.NULL)
            return bridge.triggerWindowJSEvent("arciva:download", question.toString())
        }
        val name = FilesPlugin.fileName(URLUtil.guessFileName(url, disposition, type))
        if (isOwn) {
            // It shows how far it is, and has the button to cancel it.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 0)
            }
            Downloads.start(this, url, name, type, decision == MobileData.Download.ANY_NETWORK)
            Toast.makeText(this, name, Toast.LENGTH_SHORT).show()
            return
        }
        val request = DownloadManager.Request(Uri.parse(url))
            .setTitle(name)
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setAllowedOverMetered(decision == MobileData.Download.ANY_NETWORK)
        if (ServerAddress.origin(url) == Server.saved(this)) {
            WebCookies(this, url).read()?.let { request.addRequestHeader("Cookie", it) }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
        } else {
            // The shared folder would need a permission.
            request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name)
        }
        getSystemService(DownloadManager::class.java).enqueue(request)
        Toast.makeText(this, name, Toast.LENGTH_SHORT).show()
    }

    private companion object {
        /** False if the page has taken the event. */
        const val ASK_FOR_BACK = "dispatchEvent(new Event('arciva:back', {cancelable: true}))"

        val PLUGINS = listOf(
            ServerPlugin::class.java,
            FilesPlugin::class.java,
            BackupPlugin::class.java,
            CardPlugin::class.java,
            PhonePlugin::class.java,
            LibraryPlugin::class.java,
            OfflinePlugin::class.java,
            LockPlugin::class.java,
            SharePlugin::class.java,
        )
    }
}
