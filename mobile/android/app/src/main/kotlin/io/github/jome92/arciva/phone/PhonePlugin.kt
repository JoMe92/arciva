package io.github.jome92.arciva.phone

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.database.sqlite.SQLiteException
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult
import androidx.annotation.RequiresApi
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import io.github.jome92.arciva.backup.BackupFiles
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.Conditions
import io.github.jome92.arciva.backup.Entry
import io.github.jome92.arciva.backup.PhoneMedia
import io.github.jome92.arciva.backup.PhonePhoto
import io.github.jome92.arciva.backup.networkOf
import io.github.jome92.arciva.library.LibraryDatabase
import io.github.jome92.arciva.library.LibraryStore
import io.github.jome92.arciva.offline.Offline
import java.io.IOException
import java.util.concurrent.TimeUnit

/** The photos of the phone in the interface: those that wait for the backup, and those that can go. */
@CapacitorPlugin(name = "ArcivaPhone")
class PhonePlugin : Plugin() {
    private class Deletion(val call: PluginCall, val photos: List<PhonePhoto>, val answer: JSObject)

    private val settings by lazy { BackupSettings(context) }
    private lateinit var question: ActivityResultLauncher<IntentSenderRequest>
    private var deletion: Deletion? = null

    override fun load() {
        question = bridge.registerForActivityResult(StartIntentSenderForResult()) { result ->
            deletion?.let {
                val allowed = result.resultCode == Activity.RESULT_OK
                val deleted = it.answer.getInt("deleted") + if (allowed) it.photos.size else 0
                it.call.resolve(it.answer.put("deleted", deleted).put("cancelled", !allowed))
            }
            deletion = null
        }
    }

    private fun log(account: String) = BackupLog.of(context, Server.saved(context), account)

    /** Whose backup it is. Null if somebody else uses the app, who hears nothing about it. */
    private val account get() = settings.account?.takeIf { it == Offline.owner?.account }

    /** What the server does not have yet. Only while the backup is on, which knows what is there. */
    @PluginMethod
    fun photos(call: PluginCall) {
        val answer = JSObject()
        val files = BackupFiles(context, settings)
        val account = account
        if (account == null || !files.media.isPermitted()) return call.resolve(answer.put("photos", JSArray()))
        val entries = log(account).entries()
        val conditions = Conditions(connected = true, permitted = true, settings.problem, networkOf(context))
        val queue = files.queue(files.photos(), settings.rules, Server.saved(context), account)
        val photos = queue.files.mapNotNull { queued ->
            // Files that the user has picked are not photos of the gallery.
            val photo = queued.file as? PhonePhoto ?: return@mapNotNull null
            val entry = entries[photo.key]?.takeIf { it.version == photo.version }
            if (entry?.state == Entry.DONE) return@mapNotNull null
            val waiting = if (entry?.state == Entry.FAILED) 0 else 1
            JSObject().put("id", PhonePictures.idOf(photo.uri)).put("name", photo.name).put("type", photo.type)
                .put("taken", photo.taken).put("size", photo.size).put("problem", entry?.reason)
                .put("rule", queued.rule).put("waitsFor", conditions.waitsFor(queued.mobileData, waiting))
        }
        call.resolve(answer.put("account", account).put("photos", JSArray(photos)))
    }

    /** Opens a photo in the gallery of the phone, which can also play and share it. */
    @PluginMethod
    fun open(call: PluginCall) {
        val uri = PhonePictures.uriOf(PhonePictures.PATH + call.getString("id")) ?: return call.reject("Unknown photo")
        val intent = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, context.contentResolver.getType(uri))
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        try {
            activity.startActivity(intent)
            call.resolve()
        } catch (_: ActivityNotFoundException) {
            call.reject("No app of this phone can open it.")
        }
    }

    /** How much space the photos take that were backed up and are older than `days`. */
    @PluginMethod
    fun backedUp(call: PluginCall) {
        val photos = account?.let { backedUp(it, call.getInt("days") ?: 0) }.orEmpty()
        call.resolve(
            JSObject()
                .put("possible", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
                .put("photos", photos.size)
                .put("bytes", photos.sumOf(PhonePhoto::size)),
        )
    }

    private fun backedUp(account: String, days: Int): List<PhonePhoto> {
        val media = PhoneMedia(context)
        if (!media.isPermitted()) return emptyList()
        val entries = log(account).entries()
        val limit = System.currentTimeMillis() - TimeUnit.DAYS.toMillis(days.toLong())
        return media.photos().filter { photo ->
            val entry = entries[photo.key]
            photo.taken <= limit && entry?.state == Entry.DONE && entry.version == photo.version
        }
    }

    /**
     * Deletes photos that the server has. Android asks the user once more. Call it again as long
     * as the answer says that there are more.
     */
    @PluginMethod
    fun free(call: PluginCall) {
        val origin = Server.saved(context)
        val account = account
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || origin == null || account == null) {
            return call.reject("This does not work on this phone.")
        }
        if (deletion != null) return call.reject("Android is still asking about other photos.")
        val changes = try {
            LibraryStore(LibraryDatabase.of(context)).waiting()
        } catch (_: SQLiteException) {
            return call.reject("The phone cannot say which photos have changes that wait. Nothing was deleted.")
        }
        val found = try {
            val api = ArcivaApi(origin, WebCookies(origin)) { Server.check(context, origin) }
            if (api.account() != account) return call.reject("The backup belongs to another account.")
            val log = log(account)
            val space = SpaceOnPhone<PhonePhoto>(api, { log.checksum(it)?.sha256 }) { photo, sha256, assetId ->
                photo.spot in changes.spots || sha256 in changes.checksums || assetId in changes.photos
            }
            space.find(backedUp(account, call.getInt("days") ?: 0), AT_ONCE)
        } catch (error: ApiError) {
            return call.reject(error.message)
        } catch (_: IOException) {
            return call.reject("The server does not answer. Nothing was deleted.")
        }
        val answer = JSObject().put("kept", found.kept).put("withChanges", found.withChanges).put("more", found.more)
        delete(Deletion(call, found.safe, answer))
    }

    @RequiresApi(Build.VERSION_CODES.R)
    private fun delete(wanted: Deletion) {
        // Android asks only about files that it knows as photos. Others can go if the app made them.
        val (known, others) = wanted.photos.partition { !PhonePictures.idOf(it.uri).startsWith("file/") }
        val gone = others.count { deleteOwn(it.uri) }
        wanted.answer.put("deleted", gone).put("kept", wanted.answer.getInt("kept") + others.size - gone)
        if (known.isEmpty()) return wanted.call.resolve(wanted.answer)
        val request = MediaStore.createDeleteRequest(context.contentResolver, known.map(PhonePhoto::uri))
        deletion = Deletion(wanted.call, known, wanted.answer)
        activity.runOnUiThread { question.launch(IntentSenderRequest.Builder(request).build()) }
    }

    private fun deleteOwn(uri: Uri) = try {
        context.contentResolver.delete(uri, null, null) > 0
    } catch (_: SecurityException) {
        false
    }

    private companion object {
        /** So many addresses fit into one question to Android. */
        const val AT_ONCE = 1_000
    }
}
