package io.github.jome92.arciva.card

import android.content.ContentResolver
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.MediaStore.MediaColumns
import android.webkit.MimeTypeMap
import androidx.annotation.RequiresApi
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.UnreadableFile
import io.github.jome92.arciva.backup.BackupQueue
import io.github.jome92.arciva.backup.PhoneMedia
import io.github.jome92.arciva.backup.SourceFile
import io.github.jome92.arciva.readFile
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.security.MessageDigest

/** This phone takes files of this kind into no folder. */
class NotAccepted : Exception()

/** Copies files of a card into the gallery of the phone, and compares each copy with the card. */
@RequiresApi(Build.VERSION_CODES.Q)
class PhoneCopies(private val context: Context, private val stopped: () -> Boolean) {
    private val resolver: ContentResolver = context.contentResolver

    /**
     * Returns the place of the complete copy, or null if the work was stopped. The place names this
     * file in this state, so it is another one after a change.
     */
    @Throws(IOException::class, UnreadableFile::class, NotAccepted::class)
    fun copy(file: SourceFile, folder: String, modified: Long, onCopied: (Long) -> Unit): String? {
        val uri = PhonePlace.of(file.name, file.type, folder, typeOf(file.name)).firstNotNullOfOrNull { place ->
            try {
                resolver.insert(collection(place), values(file, place, modified)) ?: throw IOException()
            } catch (_: RuntimeException) {
                // Android refuses in many ways: the type, the folder, or too many files with this name.
                null
            }
        } ?: throw NotAccepted()
        var complete = false
        try {
            val written = resolver.openOutputStream(uri)?.use { out ->
                readFile { file.open() }.use { transfer(it, out, onCopied) }
            } ?: return null
            val read = resolver.openInputStream(uri)?.use { transfer(it, null) {} } ?: return null
            if (written != read) throw UnreadableFile(IOException("The copy is not the same."))
            resolver.update(uri, ContentValues().apply { put(MediaColumns.IS_PENDING, 0) }, null, null)
            val place = placeOf(uri) ?: throw IOException()
            complete = true
            return place
        } catch (_: IllegalArgumentException) {
            throw NotAccepted()
        } catch (_: IllegalStateException) {
            throw NotAccepted()
        } finally {
            if (!complete) resolver.delete(uri, null, null)
        }
    }

    /** Whether the copy goes where only this app sees it, see [PhonePlace]. */
    fun isBesides(file: SourceFile, folder: String) =
        PhonePlace.of(file.name, file.type, folder, typeOf(file.name)).first().folder != folder

    /** Whether the copy is still there as it was made. */
    fun isThere(place: String) = placeOf(Uri.parse(place.substringBefore('#'))) == place

    /**
     * The place of the copy that this phone has already, for example because the log was lost. A card that was
     * used again has other photos with the same names, and RAW files of one camera often have the
     * same size. So only the content counts.
     */
    @Throws(IOException::class, UnreadableFile::class)
    fun find(file: SourceFile, folder: String): String? {
        val same = withSameName(file, folder)
        if (same.isEmpty()) return null
        val sha256 = readFile { file.open() }.use { transfer(it, null) {} } ?: return null
        return same.firstOrNull { checksum(it) == sha256 }?.let(::placeOf)
    }

    /** Null if it cannot be read. Then it does not count as a copy. */
    private fun checksum(uri: Uri): String? = try {
        // Of a copy from an earlier installation, Android leaves out the place, unless asked for all.
        val whole = if (PhoneMedia.mayReadPlaces(context)) MediaStore.setRequireOriginal(uri) else uri
        resolver.openInputStream(whole)?.use { transfer(it, null) {} }
    } catch (_: IOException) {
        null
    } catch (_: UnreadableFile) {
        null
    } catch (_: RuntimeException) {
        null
    }

    /** Also `IMG_1 (1).CR3`, as Android calls the second one. */
    private fun withSameName(file: SourceFile, folder: String): List<Uri> {
        val where = "${MediaColumns.RELATIVE_PATH} IN (?, ?) AND ${MediaColumns.SIZE} = ?"
        val values = arrayOf("$folder/", "${BackupQueue.besides(folder)}/", "${file.size}")
        val files = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        val columns = arrayOf(MediaColumns._ID, MediaColumns.DISPLAY_NAME)
        return resolver.query(files, columns, where, values, null)?.use { row ->
            buildList {
                while (row.moveToNext()) {
                    if (PhonePlace.isNameOf(row.getString(1).orEmpty(), file.name)) add(ContentUris.withAppendedId(files, row.getLong(0)))
                }
            }
        }.orEmpty()
    }

    /** Null if the file is gone. */
    private fun placeOf(uri: Uri): String? = try {
        val columns = arrayOf(MediaColumns.SIZE, MediaColumns.DATE_MODIFIED)
        resolver.query(uri, columns, null, null, null)
            ?.use { if (it.moveToFirst()) "$uri#${it.getLong(0)}-${it.getLong(1)}" else null }
    } catch (_: RuntimeException) {
        null
    }

    private fun values(file: SourceFile, place: PhonePlace, modified: Long) = ContentValues().apply {
        put(MediaColumns.DISPLAY_NAME, file.name)
        put(MediaColumns.MIME_TYPE, place.type)
        put(MediaColumns.RELATIVE_PATH, place.folder)
        put(MediaColumns.DATE_MODIFIED, modified / 1000)
        // Nobody else sees the file until it is complete.
        put(MediaColumns.IS_PENDING, 1)
    }

    private fun collection(place: PhonePlace): Uri {
        val volume = MediaStore.VOLUME_EXTERNAL_PRIMARY
        return when (place.type.substringBefore('/')) {
            "image" -> MediaStore.Images.Media.getContentUri(volume)
            "video" -> MediaStore.Video.Media.getContentUri(volume)
            else -> MediaStore.Files.getContentUri(volume)
        }
    }

    private fun typeOf(name: String) =
        MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())

    /** The checksum of what went through. Null if the work was stopped. */
    private fun transfer(from: InputStream, to: OutputStream?, onCopied: (Long) -> Unit): String? {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(ArcivaApi.BUFFER)
        var copied = 0L
        while (true) {
            if (stopped()) return null
            val length = readFile { from.read(buffer) }
            if (length < 0) return digest.digest().joinToString("") { "%02x".format(it) }
            digest.update(buffer, 0, length)
            to?.write(buffer, 0, length)
            copied += length
            onCopied(copied)
        }
    }
}
