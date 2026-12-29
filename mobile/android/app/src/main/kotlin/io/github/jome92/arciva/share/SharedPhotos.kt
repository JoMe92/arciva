package io.github.jome92.arciva.share

import android.Manifest
import android.content.ContentResolver
import android.content.ContentUris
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
import io.github.jome92.arciva.UnreadableFile
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.Checksum
import io.github.jome92.arciva.backup.FileOrigin
import io.github.jome92.arciva.backup.PhoneMedia
import io.github.jome92.arciva.backup.RuleOwners
import io.github.jome92.arciva.backup.SourceFile
import io.github.jome92.arciva.card.NotAccepted
import io.github.jome92.arciva.card.PhoneCopies
import io.github.jome92.arciva.library.Spot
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

    /** The phone has no place for it, or does not take this kind of file. */
    class NotSaved(message: String) : Exception(message)

    /**
     * Without a server, the gallery is the only place for a photo. Returns its file there: the one that
     * is there already with the same content, or a new one that is byte for byte as it was shared.
     */
    fun save(key: String): Spot {
        val owner = Offline.known(context)
        val file = folder.file(owner, key)?.takeIf { owner == SharedFolder.PHONE }?.let { Shared(key, it) } ?: throw NotSaved("The photo is not there any more.")
        try {
            val sha256 = Checksum.of(file).sha256
            val same = PhoneMedia(context).readSizes(listOf(file.size)).orEmpty().firstOrNull { photo ->
                try {
                    Checksum.of(photo).sha256 == sha256
                } catch (_: UnreadableFile) {
                    false
                }
            }
            if (same != null) return same.spot
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw NotSaved("Saving shared photos without a server needs Android 10.")
            val settings = BackupSettings(context)
            val album = settings.freeFolder(ALBUM, RuleOwners.PHONE, null)
            // First, so that the photo is never there without the library knowing it.
            settings.addImport(RuleOwners.PHONE, album, null, null, isCard = false)
            val place = PhoneCopies(context) { false }.copy(file, album, file.modified) {} ?: throw IOException()
            return Spot(MediaStore.VOLUME_EXTERNAL_PRIMARY, ContentUris.parseId(Uri.parse(place.substringBefore('#'))))
        } catch (_: NotAccepted) {
            throw NotSaved("This phone does not accept this kind of file.")
        } catch (_: UnreadableFile) {
            throw NotSaved("The file cannot be read.")
        } catch (_: IOException) {
            throw NotSaved("The photo could not be saved. The phone may be full.")
        }
    }

    private class Shared(override val key: String, private val file: File) : SourceFile {
        val modified = file.lastModified()
        override val version = "${file.length()}-$modified"
        override val name: String = file.name
        override val type = typeOf(key)
        override val folder: String? = null
        override val size = file.length()
        override val origin = FileOrigin.FOLDER
        override fun open(): InputStream = file.inputStream()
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

        /** Beside the copies of cards, and not where exports go. */
        private const val ALBUM = "Shared"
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
