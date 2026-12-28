package io.github.jome92.arciva.share

import android.Manifest
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.webkit.WebResourceResponse
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import io.github.jome92.arciva.FilesPlugin
import io.github.jome92.arciva.offline.Offline
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream

/**
 * Photos and videos that other apps have shared with Arciva. They are copied at once, because
 * Android only lets the app read them for a while. The copies wait until the user has chosen
 * where they go.
 */
class SharedPhotos(private val context: Context) {
    class Waiting(val key: String, val name: String, val type: String)

    private val folder = folder(context)

    /** Nobody has come back for these. */
    fun forgetOld() = folder.forgetOld(System.currentTimeMillis() - KEPT_MS)

    /** For `owner`, who was known when they came. Returns how many could not be copied. */
    fun keep(photos: List<Uri>, owner: String?): Int {
        val now = System.currentTimeMillis()
        return photos.withIndex().count { (index, photo) -> !keep(photo, "$now-${"%04d".format(index)}", owner) }
    }

    private fun keep(photo: Uri, name: String, owner: String?): Boolean {
        val type = context.contentResolver.getType(photo).orEmpty()
        if (!isPhoto(type)) return false
        // The folder says the kind, and the file has the name that the photo had.
        val key = "$name.${type.replace('/', '.')}"
        val place = folder.begin(key)
        return try {
            place.mkdirs()
            open(photo).use { content -> File(place, nameOf(photo)).outputStream().use(content::copyTo) }
            folder.keep(key, owner) { Offline.known(context) }
            true
        } catch (_: IOException) {
            place.deleteRecursively()
            false
        } catch (_: SecurityException) {
            place.deleteRecursively()
            false
        }
    }

    /** Android removes the place from what apps read, unless they ask for the original. */
    private fun open(photo: Uri): InputStream {
        val resolver = context.contentResolver
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && photo.authority == MediaStore.AUTHORITY && mayReadPlaces()) {
            try {
                resolver.openInputStream(MediaStore.setRequireOriginal(photo))?.let { return it }
            } catch (_: Exception) {
                // Not for this photo. Without its place is better than not at all.
            }
        }
        return resolver.openInputStream(photo) ?: throw FileNotFoundException()
    }

    private fun mayReadPlaces() = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_MEDIA_LOCATION) ==
        PackageManager.PERMISSION_GRANTED

    private fun nameOf(photo: Uri): String {
        val name = context.contentResolver.query(photo, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { if (it.moveToFirst()) it.getString(0) else null }
        return FilesPlugin.fileName(name.orEmpty())
    }

    /** The oldest first. */
    fun waiting(): List<Waiting> = folder.of(Offline.known(context)).mapNotNull { place ->
        val file = place.listFiles()?.singleOrNull() ?: return@mapNotNull null
        Waiting(place.name, file.name, typeOf(place.name))
    }

    /** Without keys, all of them. */
    fun forget(keys: List<String>?) {
        val owner = Offline.known(context)
        if (keys == null) folder.forgetAll(owner) else folder.forget(owner, keys)
    }

    /** Shows one in the interface, which imports it like a chosen file. */
    fun answer(path: String): WebResourceResponse {
        val key = path.removePrefix(PATH)
        val content = try {
            folder.file(Offline.known(context), key)?.inputStream()
        } catch (_: IOException) {
            // Deleted at this moment. An exception here would end the app.
            null
        }
        val headers = mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff")
        return if (content == null) {
            WebResourceResponse("text/plain", null, 404, "Not Found", headers, ByteArray(0).inputStream())
        } else {
            WebResourceResponse(typeOf(key), null, 200, "OK", headers, content)
        }
    }

    companion object {
        const val PATH = "/_phone/shared/"
        private const val KEPT_MS = 7 * 24 * 60 * 60 * 1000L

        fun folder(context: Context) = SharedFolder(File(context.noBackupFilesDir, "shared"))

        private fun isPhoto(type: String) = Regex("(image|video)/[A-Za-z0-9.+-]{1,80}").matches(type)

        fun typeOf(key: String) = key.substringAfter('.').replaceFirst('.', '/')

        /** What another app shares. Anybody can send such a message, so it is not trusted. */
        fun inMessage(context: Context, message: Intent): List<Uri> {
            val shared = when (message.action) {
                Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(message, Intent.EXTRA_STREAM, Uri::class.java))
                Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(message, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
                else -> emptyList()
            }
            return shared.filter { isForeign(it.scheme, it.authority, context.packageName) }
        }

        /** Otherwise another app could name files that only Arciva can read. */
        fun isForeign(scheme: String?, authority: String?, own: String) =
            scheme == ContentResolver.SCHEME_CONTENT && authority != null &&
                // A user of the phone can stand before it, as in `10@media`.
                authority.substringAfterLast('@').let { it != own && !it.startsWith("$own.") }
    }
}
