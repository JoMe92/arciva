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
import io.github.jome92.arciva.backup.RuleOwners
import io.github.jome92.arciva.backup.Checksum
import io.github.jome92.arciva.backup.UncheckedWifi
import io.github.jome92.arciva.backup.networkOf
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.library.LibraryDatabase
import io.github.jome92.arciva.library.LibraryEvents
import io.github.jome92.arciva.library.LibraryStore
import io.github.jome92.arciva.library.PlaceRow
import io.github.jome92.arciva.library.Spot
import io.github.jome92.arciva.library.photosWithoutFile
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.pageThread
import io.github.jome92.arciva.whileOpen
import java.io.IOException
import java.util.concurrent.TimeUnit

/** The photos of the phone in the interface: those that wait for the backup, and those that can go. */
@CapacitorPlugin(name = "ArcivaPhone")
class PhonePlugin : Plugin() {
    private val settings by lazy { BackupSettings(context) }

    /** Of its own, as the server is asked about all photos. */
    private val asking = pageThread()
    private lateinit var question: ActivityResultLauncher<IntentSenderRequest>

    /** Goes on with the answer of the user to the question of Android. */
    @Volatile
    private var waiting: ((allowed: Boolean) -> Unit)? = null

    override fun handleOnDestroy() = asking.shutdown()

    override fun load() {
        question = bridge.registerForActivityResult(StartIntentSenderForResult()) { result ->
            waiting?.let { goOn -> asking.execute { goOn(result.resultCode == Activity.RESULT_OK) } }
            waiting = null
        }
    }

    private fun log(account: String) = BackupLog.of(context, Server.saved(context), account)

    /** Whose backup it is. Null if somebody else uses the app, who hears nothing about it. */
    private val account get() = settings.account?.takeIf { it == Offline.owner?.account }

    /** The backup as the account sees it that uses the app. */
    private fun backup(files: BackupFiles) = files.of(Offline.owner?.account, Server.saved(context))

    /** What the server does not have yet. Only while the backup is on, which knows what is there. */
    @PluginMethod
    fun photos(call: PluginCall) {
        val answer = JSObject()
        val files = BackupFiles(context, settings)
        val account = account
        if (account == null || !files.media.isPermitted()) return call.resolve(answer.put("photos", JSArray()))
        val backup = backup(files)
        val data = PhoneData.of(context)
        val conditions = Conditions(
            connected = true, permitted = true, backup.seen.problem, networkOf(context), data.left(), data.isForbidden,
            UncheckedWifi.reason(context),
        )
        val photos = backup.missing.mapNotNull { (queued, entry) ->
            // Files that the user has picked are not photos of the gallery.
            val photo = queued.file as? PhonePhoto ?: return@mapNotNull null
            val waiting = if (entry?.state == Entry.FAILED) 0 else 1
            JSObject().put("id", PhonePictures.idOf(photo.uri)).put("name", photo.name).put("type", photo.type)
                .put("taken", photo.taken).put("size", photo.size).put("problem", entry?.reason)
                .put("rule", queued.rule).put("waitsFor", conditions.waitsFor(queued.mobileData, waiting, queued.size))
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
        val photos = backedUp().filter(olderThan(call.getInt("days") ?: 0))
        call.resolve(
            JSObject()
                .put("possible", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
                // An app from before would not know what `deleted` asks for.
                .put("deletedToo", true)
                .put("photos", photos.size)
                .put("bytes", photos.sumOf(PhonePhoto::size)),
        )
    }

    private fun backedUp(): List<PhonePhoto> {
        val files = BackupFiles(context, settings)
        return if (files.media.isPermitted()) backup(files).backedUp else emptyList()
    }

    private fun olderThan(days: Int): (PhonePhoto) -> Boolean {
        val limit = System.currentTimeMillis() - TimeUnit.DAYS.toMillis(days.toLong())
        return { it.taken <= limit }
    }

    /** What `free` with `deleted` would take. Only the server knows it, so it is asked about each photo. */
    @PluginMethod
    fun withDeleted(call: PluginCall) = asking.execute {
        val isOld = olderThan(call.getInt("days") ?: 0)
        val (_, found) = find(call, Int.MAX_VALUE, deletedToo = true, isOld, reads = false) ?: return@execute
        call.resolve(
            JSObject().put("photos", found.safe.size).put("bytes", found.safe.sumOf(PhonePhoto::size))
                .put("deleted", found.lastCopies.size).put("inTrash", found.inTrash)
                .put("unasked", Deletion.unasked(found, ::isKnown).size),
        )
    }

    /**
     * Deletes photos that the server has, and with `deleted` also those that the user has deleted
     * there for good. Android asks the user once more, but not about files that it does not know as
     * photos. If the user has agreed to delete the last copies of such files, `unasked` says how
     * many. Call it again as long as the answer says that there are more.
     */
    @PluginMethod
    fun free(call: PluginCall) = asking.execute {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            return@execute call.reject("This does not work on this phone.")
        }
        if (waiting != null) return@execute call.reject("Android is still asking about other photos.")
        val deletedToo = call.getBoolean("deleted") ?: false
        val (space, found) = find(call, AT_ONCE, deletedToo, olderThan(call.getInt("days") ?: 0), reads = true)
            ?: return@execute
        val answer = JSObject().put("withChanges", found.withChanges).put("inTrash", found.inTrash).put("more", found.more)
        val deletion = Deletion(found, ::isKnown, call.getInt("unasked") ?: 0, space::isAsBefore) { deleteOwn(it.uri) }
        if (deletion.asked.isEmpty()) return@execute end(call, deletion, answer, allowed = true)
        val request = MediaStore.createDeleteRequest(context.contentResolver, deletion.asked.map(PhonePhoto::uri))
        waiting = { allowed -> end(call, deletion, answer, allowed) }
        whileOpen { question.launch(IntentSenderRequest.Builder(request).build()) }
    }

    /** Whether the phone has a trash that `trash` can use. The page only knows an invented version of Android. */
    @PluginMethod
    fun hasTrash(call: PluginCall) = call.resolve(JSObject().put("possible", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R))

    /**
     * Without a server: moves the files of these photos into the trash of the phone. Android asks the
     * user. `photos` are those that went, and `kept` those that Android does not know as photos, or
     * whose file is another one than the user has seen.
     */
    @PluginMethod
    fun trash(call: PluginCall) = asking.execute {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || Server.saved(context) != null) {
            return@execute call.reject("This does not work on this phone.")
        }
        if (waiting != null) return@execute call.reject("Android is still asking about other photos.")
        try {
            val ids = call.getArray("photos")?.toList<String>().orEmpty().distinct()
            val store = LibraryStore(LibraryDatabase.of(context))
            val files = ids.associateWith { filesOf(store, it) }.filterValues { it.isNotEmpty() }
            fun end(allowed: Boolean) {
                // Android may have moved only some of them. What is still in the gallery is not gone.
                val gone = if (allowed) goneOf(files) else emptySet()
                if (allowed) {
                    store.markGone(RuleOwners.PHONE, gone)
                    PhoneMedia.forget()
                    LibraryEvents.changed()
                }
                val kept = if (allowed) ids.size - gone.size else ids.size - files.size
                call.resolve(JSObject().put("photos", JSArray(gone)).put("kept", kept).put("cancelled", !allowed))
            }
            if (files.isEmpty()) return@execute end(allowed = true)
            val request = MediaStore.createTrashRequest(context.contentResolver, files.values.flatten().map(PhonePhoto::uri), true)
            waiting = { allowed ->
                try {
                    end(allowed)
                } catch (error: RuntimeException) {
                    // Android has moved them already. The next look at the gallery finds out which.
                    call.reject("Arciva could not note what was deleted. It looks at the gallery again by itself.", error)
                }
            }
            whileOpen { question.launch(IntentSenderRequest.Builder(request).build()) }
        } catch (error: RuntimeException) {
            call.reject("The photos cannot be deleted from this phone.", error)
        }
    }

    /** The next look at the gallery finds those that Android does not name now. */
    private fun goneOf(files: Map<String, List<PhonePhoto>>): Set<String> {
        val left = PhoneMedia(context).read(files.values.flatten().map { it.spot.mediaId })
        return photosWithoutFile(files.mapValues { (_, list) -> list.map(PhonePhoto::spot) }, left?.map(PhonePhoto::spot))
    }

    /** All files of a photo. None if one of them cannot go, or was changed since the library has seen it. */
    private fun filesOf(store: LibraryStore, photo: String): List<PhonePhoto> {
        val places = store.placesOf(RuleOwners.PHONE, photo).associateBy(PlaceRow::spot)
        val there = PhoneMedia(context).read(places.keys.map(Spot::mediaId)).orEmpty().filter { it.spot in places }
        return if (there.all { isKnown(it) && it.version == places[it.spot]?.version }) there else emptyList()
    }

    /**
     * What can go at this moment. Null if nobody can say it, which the page then hears. Only with
     * `reads`, the files are compared with what was backed up, which takes long.
     */
    private fun find(
        call: PluginCall,
        limit: Int,
        deletedToo: Boolean,
        isWanted: (PhonePhoto) -> Boolean,
        reads: Boolean,
    ): Pair<SpaceOnPhone<PhonePhoto>, SpaceOnPhone.Found<PhonePhoto>>? {
        val refuse = { reason: String? ->
            call.reject(reason)
            null
        }
        val origin = Server.saved(context)
        val account = account
        if (origin == null || account == null) return refuse("This does not work on this phone.")
        return try {
            val store = LibraryStore(LibraryDatabase.of(context))
            var changes = store.waiting()
            val api = ArcivaApi(origin, WebCookies(context, origin)) { Server.check(context, origin) }
            if (api.account() != account) return refuse("The backup belongs to another account.")
            val log = log(account)
            val space = SpaceOnPhone<PhonePhoto>(
                api,
                { log.checksum(it)?.sha256 },
                { photo, sha256, assetId ->
                    photo.spot in changes.spots || sha256 in changes.checksums || assetId in changes.photos
                },
                { photo, sha256 -> !reads || isUnchanged(photo, sha256) },
                { photo -> if (reads && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) photo.state() else true },
            )
            // Without the deleted ones, the server hears only about those that are old enough.
            val found = space.find(backedUp().filter { deletedToo || isWanted(it) }, limit, deletedToo, isWanted)
            if (!reads) return space to found
            changes = store.waiting()
            space to space.again(found)
        } catch (_: SQLiteException) {
            refuse("The phone cannot say which photos have changes that wait. Nothing was deleted.")
        } catch (error: ApiError) {
            refuse(error.message)
        } catch (_: IOException) {
            refuse("The server does not answer. Nothing was deleted.")
        }
    }

    /** Reads the whole file. If that fails, nobody knows, and it stays. */
    private fun isUnchanged(photo: PhonePhoto, sha256: String) = try {
        Checksum.of(photo).sha256 == sha256
    } catch (_: IOException) {
        false
    } catch (_: SecurityException) {
        false
    }

    /** Android asks only about files that it knows as photos. */
    private fun isKnown(photo: PhonePhoto) = !PhonePictures.idOf(photo.uri).startsWith("file/")

    private fun end(call: PluginCall, deletion: Deletion<PhonePhoto>, answer: JSObject, allowed: Boolean) {
        val ended = deletion.end(allowed)
        if (ended.deleted > 0) PhoneMedia.forget()
        call.resolve(answer.put("deleted", ended.deleted).put("kept", ended.kept).put("unasked", ended.unasked).put("cancelled", !allowed))
    }

    /** Others can go if the app made them. */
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
