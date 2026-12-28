package io.github.jome92.arciva.card

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.StatFs
import androidx.activity.result.ActivityResult
import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.RuleOwners
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.whileOpen
import java.io.IOException

/** Imports photos from memory cards and drives that are connected with the phone. */
@CapacitorPlugin(name = "ArcivaCard")
class CardPlugin : Plugin() {
    private val settings by lazy { CardSettings(context) }

    /** Lets the user choose a folder, and says what is in it. Without a choice, the answer is empty. */
    @PluginMethod
    fun choose(call: PluginCall) = whileOpen {
        startActivityForResult(call, Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), "chosen")
    }

    @ActivityCallback
    private fun chosen(call: PluginCall?, result: ActivityResult) {
        val tree = result.data?.data?.takeIf { result.resultCode == Activity.RESULT_OK }
        if (tree == null) {
            call?.resolve()
            return
        }
        // The import goes on after the app was closed.
        context.contentResolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        // Thousands of files take a while, and this is the thread of the interface.
        bridge.execute { call?.let { describe(it, tree) } }
    }

    private fun describe(call: PluginCall, tree: Uri) {
        try {
            val card = Card(context, tree)
            val files = card.files()
            call.resolve(
                JSObject()
                    .put("tree", tree.toString())
                    .put("name", card.name)
                    .put("photos", files.size)
                    .put("bytes", files.sumOf(CardFile::size))
                    .put("freeBytes", StatFs(Environment.getExternalStorageDirectory().path).availableBytes)
                    // Older versions of Android would need another permission for it.
                    .put("canCopy", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q),
            )
        } catch (_: IOException) {
            call.reject("This folder cannot be read.")
        }
    }

    @PluginMethod
    fun start(call: PluginCall) {
        val tree = call.getString("tree") ?: return call.reject("No folder is chosen.")
        val named = call.getString("account") ?: return call.reject("Nobody is logged in.")
        val isAlone = Server.saved(context) == null
        val account = if (isAlone && named == THIS_PHONE) RuleOwners.PHONE else named
        // The answer would be empty, as for everybody who has not started the import.
        val viewer = Offline.viewer(context) ?: return call.reject("Nobody is logged in.")
        if (viewer != account) return call.reject("Somebody else is logged in now.")
        if (isAlone && call.getBoolean("copy") != true) return call.reject("Without a server, photos can only be copied to this phone.")
        if (isRunning()) return call.reject("Another import is still running.")
        val title = call.getString("title")
        val name = call.getString("name") ?: "Card"
        val old = settings.current?.tree
        settings.current = CardImport(
            tree,
            name,
            account,
            call.getString("project"),
            title,
            call.getBoolean("copy") ?: false,
            freeFolder(title ?: call.getString("folder") ?: name, account, call.getString("project")),
            call.getInt("photos") ?: 0,
            call.getBoolean("mobileData") ?: false,
            call.getBoolean("pastLimit") ?: false,
        )
        if (old != null && old != tree) release(old)
        CardWorker.start(context)
        call.resolve(status())
    }

    @PluginMethod
    fun tryAgain(call: PluginCall) {
        // Without an answer of the user, the one from the start counts.
        call.getBoolean("mobileData")?.let { settings.allow(it, call.getBoolean("pastLimit") == true) }
        settings.tryAgain()
        CardWorker.start(context)
        call.resolve(status())
    }

    /** Stops the import, or takes its result away. What has arrived stays. */
    @PluginMethod
    fun close(call: PluginCall) {
        WorkManager.getInstance(context).cancelUniqueWork(CardWorker.RUN)
        settings.current?.let { release(it.tree) }
        settings.current = null
        call.resolve(status())
    }

    @PluginMethod
    fun status(call: PluginCall) = call.resolve(status())

    /** Two projects never share a folder, or photos that still wait would go to the wrong one. */
    private fun freeFolder(title: String, account: String, project: String?): String {
        val folder = CardImport.folder(title)
        val taken = BackupSettings(context).imports
            .filterNot { it.account == account && it.project == project }.map { it.path }
        return generateSequence(1) { it + 1 }.map { if (it == 1) folder else "$folder $it" }.first { it !in taken }
    }

    private fun release(tree: String) {
        try {
            context.contentResolver
                .releasePersistableUriPermission(Uri.parse(tree), Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: SecurityException) {
            // Android has already taken it away.
            return
        }
    }

    private fun isRunning() = WorkManager.getInstance(context)
        .getWorkInfosForUniqueWork(CardWorker.RUN).get()
        .any { it.state == WorkInfo.State.RUNNING }

    private fun status(): JSObject {
        // Whoever else logs in on this phone does not hear about it.
        val card = settings.current?.takeIf { it.account == Offline.viewer(context) } ?: return JSObject()
        val answer = JSObject()
            .put("name", card.name)
            .put("copy", card.copy)
            .put("project", card.project)
            .put("photos", card.photos)
            .put("done", settings.done)
            .put("finished", settings.finished)
            .put("problem", settings.problem)
            .put("bytesLeft", settings.bytesLeft)
            .put("besides", settings.besides)
            .put("failed", settings.failures)
        CardWorker.progress?.let {
            answer.put("done", it.done).put("photos", it.total).put("sending", it.name)
                .put("bytes", it.bytes).put("totalBytes", it.totalBytes)
        }
        return answer
    }

    private companion object {
        /** The user of the interface without a server, see `answer.ts`. */
        const val THIS_PHONE = "this-phone"
    }
}
