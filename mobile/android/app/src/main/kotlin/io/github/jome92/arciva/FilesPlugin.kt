package io.github.jome92.arciva

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.annotation.RequiresApi
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import io.github.jome92.arciva.library.Library
import io.github.jome92.arciva.library.LibraryPictures
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Shares and saves files that the interface made. They come in parts, because a WebView passes
 * only text to the app, and a whole photo would need several times its size in memory.
 */
@CapacitorPlugin(
    name = "ArcivaFiles",
    permissions = [Permission(alias = "storage", strings = [Manifest.permission.WRITE_EXTERNAL_STORAGE])],
)
class FilesPlugin : Plugin() {
    private class Outgoing(val file: File, val type: String, val scope: String? = null) {
        var shared = false
    }

    private val exports = pageThread()
    private val library by lazy { Library(context) }
    private val pictures by lazy { LibraryPictures(context) }
    private var server: String? = null

    private val outgoing = ConcurrentHashMap<String, Outgoing>()
    private val folder get() = File(context.cacheDir, "outgoing")

    override fun handleOnDestroy() {
        exports.shutdownNow()
    }

    override fun load() {
        server = Server.saved(context)
        // Another app may still read what was shared last.
        val limit = System.currentTimeMillis() - KEPT_MILLISECONDS
        folder.listFiles()?.filter { it.lastModified() < limit }?.forEach(File::deleteRecursively)
    }

    @PluginMethod
    fun create(call: PluginCall) {
        val id = UUID.randomUUID().toString()
        val file = File(File(folder, id), fileName(call.getString("name").orEmpty()))
        if (!file.parentFile!!.mkdirs() || !file.createNewFile()) return call.reject(NO_SPACE)
        outgoing[id] = Outgoing(file, call.getString("type").orEmpty().ifEmpty { "application/octet-stream" })
        call.resolve(JSObject().put("id", id))
    }

    /** No pixels cross the bridge. Only a finished JPEG gets a handle for save and share. */
    @PluginMethod
    fun render(call: PluginCall) = exports.execute {
        val id = UUID.randomUUID().toString()
        val file = File(File(folder, id), fileName(call.getString("name").orEmpty()))
        var complete = false
        try {
            val scope = library.scope()
            val photo = call.getString("photo")
            val edits = call.getString("edits")
            val edge = call.getInt("edge")
            val quality = call.getInt("quality")
            if (scope != null && server == Server.saved(context) && (server != null || Server.isAlone(context)) &&
                photo != null && edits != null && edits.length <= 4_000_000 && edge != null && edge >= 0 &&
                quality != null && quality in 1..100 && file.extension == "jpg" &&
                file.parentFile!!.mkdirs() && file.createNewFile() &&
                pictures.export(scope, photo, edits, edge, quality, file) &&
                !exports.isShutdown && library.scope() == scope && server == Server.saved(context)
            ) {
                outgoing[id] = Outgoing(file, "image/jpeg", scope)
                complete = true
            }
        } catch (_: IOException) {
            // The page can still use the local preview or tell the user which photos failed.
        } catch (_: RuntimeException) {
            // Android can withdraw access while a file is being read.
        } catch (_: LinkageError) {
            // The binary is missing or incompatible.
        } catch (_: OutOfMemoryError) {
            // Release the bitmap before letting the worker try.
        } finally {
            if (!complete) file.parentFile?.deleteRecursively()
        }
        call.resolve(if (complete) JSObject().put("id", id) else JSObject())
    }

    /** The chooser may still need a shared file after the export dialog has closed. */
    @PluginMethod
    fun release(call: PluginCall) {
        for (id in call.getArray("ids")?.toList<String>().orEmpty()) {
            val item = outgoing[id] ?: continue
            if (item.scope != null && outgoing.remove(id, item) && !item.shared) {
                item.file.parentFile?.deleteRecursively()
            }
        }
        call.resolve()
    }

    @PluginMethod
    fun append(call: PluginCall) {
        val target = outgoing[call.getString("id")] ?: return call.reject("Unknown file")
        if (target.scope != null) return call.reject("Unknown file")
        try {
            target.file.appendBytes(Base64.decode(call.getString("data").orEmpty(), Base64.DEFAULT))
            call.resolve()
        } catch (_: IOException) {
            call.reject(NO_SPACE)
        }
    }

    @PluginMethod
    fun share(call: PluginCall) {
        val files = files(call) ?: return
        val uris = files.map { FileProvider.getUriForFile(context, "${context.packageName}.files", it.file) }
        val intent = Intent(if (uris.size > 1) Intent.ACTION_SEND_MULTIPLE else Intent.ACTION_SEND)
        intent.type = commonType(files.map(Outgoing::type))
        call.getString("text")?.let { intent.putExtra(Intent.EXTRA_TEXT, it) }
        call.getString("title")?.let { intent.putExtra(Intent.EXTRA_SUBJECT, it) }
        if (uris.size == 1) intent.putExtra(Intent.EXTRA_STREAM, uris.single())
        if (uris.size > 1) intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))
        if (uris.isNotEmpty()) {
            // Without it, the preview of the share sheet may not read the files.
            intent.clipData = ClipData.newRawUri(null, uris.first()).apply {
                uris.drop(1).forEach { addItem(ClipData.Item(it)) }
            }
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        activity.startActivity(Intent.createChooser(intent, null))
        files.forEach { it.shared = true }
        call.resolve()
    }

    /** Pictures and films go into the gallery, everything else into the downloads. */
    @PluginMethod
    fun save(call: PluginCall) {
        val allowed = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ||
            getPermissionState("storage") == PermissionState.GRANTED
        if (allowed) saveAll(call) else whileOpen { requestPermissionForAlias("storage", call, "saveIfAllowed") }
    }

    @PermissionCallback
    private fun saveIfAllowed(call: PluginCall) {
        if (getPermissionState("storage") == PermissionState.GRANTED) {
            // This callback comes on the thread of the interface.
            bridge.execute { saveAll(call) }
        } else {
            call.reject("Arciva may not save files on this device.")
        }
    }

    private fun saveAll(call: PluginCall) {
        val files = files(call) ?: return
        try {
            for (item in files) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) saveShared(item) else saveInFolder(item)
                // An exported JPEG can be shared again after saving.
                if (item.scope == null) item.file.parentFile?.deleteRecursively()
            }
            outgoing.values.removeAll(files.filter { it.scope == null }.toSet())
            call.resolve()
        } catch (_: IOException) {
            call.reject(NO_SPACE)
        } catch (_: RuntimeException) {
            // An error that nobody catches would end the app.
            call.reject("This phone does not accept the file.")
        }
    }

    /** Saves one file where the user wants it. `saved` is false if they went back. */
    @PluginMethod
    fun saveAs(call: PluginCall) {
        // The separate document picker outlives the page. Only the files the page itself
        // supplied belong there. Native pictures go to the gallery or the share sheet.
        val item = files(call)?.singleOrNull()?.takeIf { it.scope == null } ?: return call.reject("Unknown file")
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType(item.type).putExtra(Intent.EXTRA_TITLE, item.file.name)
        whileOpen {
            try {
                startActivityForResult(call, intent, "placeChosen")
            } catch (_: ActivityNotFoundException) {
                call.reject("No app of this phone can save files.")
            }
        }
    }

    @ActivityCallback
    private fun placeChosen(call: PluginCall?, result: ActivityResult) {
        // The app was ended meanwhile. The empty file that Android has made would look like a saved one.
        val place = result.data?.data?.takeIf { result.resultCode == Activity.RESULT_OK }
        if (call == null) return place?.let(::discard) ?: Unit
        bridge.execute {
            val item = outgoing.remove(call.getArray("ids")?.toList<String>()?.singleOrNull())
            try {
                if (place != null) write(item ?: throw IOException(), place)
                call.resolve(JSObject().put("saved", place != null))
            } catch (_: IOException) {
                call.reject(NO_SPACE)
            } catch (_: RuntimeException) {
                call.reject("This phone does not accept the file.")
            } finally {
                item?.file?.parentFile?.deleteRecursively()
            }
        }
    }

    /** All of it, or nothing. */
    private fun write(item: Outgoing, place: Uri) {
        var complete = false
        try {
            // An older file of this name may be longer.
            context.contentResolver.openOutputStream(place, "wt")?.use { out -> item.file.inputStream().use { it.copyTo(out) } }
                ?: throw IOException()
            complete = true
        } finally {
            if (!complete) discard(place)
        }
    }

    private fun discard(place: Uri) {
        try {
            DocumentsContract.deleteDocument(context.contentResolver, place)
        } catch (_: IOException) {
            // It stays, and is empty or broken. Reading it says so.
        } catch (_: RuntimeException) {
        }
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private fun saveShared(item: Outgoing) = try {
        saveShared(item, item.type)
    } catch (_: RuntimeException) {
        // The gallery does not accept every RAW format.
        saveShared(item, "application/octet-stream")
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private fun saveShared(item: Outgoing, type: String) {
        val volume = MediaStore.VOLUME_EXTERNAL_PRIMARY
        val collection = when (directory(type)) {
            Environment.DIRECTORY_PICTURES -> MediaStore.Images.Media.getContentUri(volume)
            Environment.DIRECTORY_MOVIES -> MediaStore.Video.Media.getContentUri(volume)
            else -> MediaStore.Downloads.getContentUri(volume)
        }
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, item.file.name)
            put(MediaStore.MediaColumns.MIME_TYPE, type)
            put(MediaStore.MediaColumns.RELATIVE_PATH, "${directory(type)}/Arciva")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val resolver = context.contentResolver
        val uri: Uri = resolver.insert(collection, values) ?: throw IOException()
        var complete = false
        try {
            resolver.openOutputStream(uri)?.use { out -> item.file.inputStream().use { it.copyTo(out) } }
                ?: throw IOException()
            resolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            complete = true
        } finally {
            if (!complete) resolver.delete(uri, null, null)
        }
    }

    private fun saveInFolder(item: Outgoing) {
        @Suppress("DEPRECATION")
        val target = File(Environment.getExternalStoragePublicDirectory(directory(item.type)), "Arciva")
        target.mkdirs()
        val free = generateSequence(1) { it + 1 }
            .map { if (it == 1) "" else " ($it)" }
            .map { File(target, "${item.file.nameWithoutExtension}$it.${item.file.extension}") }
            .first { !it.exists() }
        item.file.copyTo(free)
        MediaScannerConnection.scanFile(context, arrayOf(free.path), arrayOf(item.type), null)
    }

    /** The files that a call names. Rejects the call and returns null if one is unknown. */
    private fun files(call: PluginCall): List<Outgoing>? {
        val ids = call.getArray("ids")?.toList<String>().orEmpty()
        val files = ids.mapNotNull(outgoing::get)
        if (files.size == ids.size) {
            if (files.none { it.scope != null }) return files
            val scope = library.scope()
            if (server == Server.saved(context) && files.all { it.scope == null || it.scope == scope }) return files
        }
        call.reject("Unknown file")
        return null
    }

    companion object {
        private const val KEPT_MILLISECONDS = 24 * 60 * 60 * 1000L
        private const val NO_SPACE = "The file could not be saved. Is there enough free space?"

        fun fileName(name: String): String =
            name.substringAfterLast('/').substringAfterLast('\\')
                .filterNot { it.isISOControl() || it in ":*?\"<>|" }
                .trim(' ', '.')
                .takeLast(120)
                .ifEmpty { "file" }

        fun directory(type: String): String = when (type.substringBefore('/')) {
            "image" -> "Pictures"
            "video" -> "Movies"
            else -> "Download"
        }

        fun commonType(types: List<String>): String {
            val kinds = types.map { it.substringBefore('/') }.distinct()
            return when {
                types.isEmpty() -> "text/plain"
                types.distinct().size == 1 -> types.first()
                kinds.size == 1 -> "${kinds.single()}/*"
                else -> "*/*"
            }
        }
    }
}
