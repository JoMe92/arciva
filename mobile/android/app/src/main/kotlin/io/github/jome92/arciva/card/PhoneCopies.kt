package io.github.jome92.arciva.card

import android.content.ContentResolver
import android.content.ContentValues
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.MediaStore.MediaColumns
import android.webkit.MimeTypeMap
import androidx.annotation.RequiresApi
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.UnreadableFile
import io.github.jome92.arciva.backup.BackupQueue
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
class PhoneCopies(private val resolver: ContentResolver, private val stopped: () -> Boolean) {
    /** Returns whether the copy is complete, or false if the work was stopped. */
    @Throws(IOException::class, UnreadableFile::class, NotAccepted::class)
    fun copy(file: SourceFile, folder: String, modified: Long, onCopied: (Long) -> Unit): Boolean {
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
            } ?: return false
            val read = resolver.openInputStream(uri)?.use { transfer(it, null) {} } ?: return false
            if (!written.contentEquals(read)) throw UnreadableFile(IOException("The copy is not the same."))
            resolver.update(uri, ContentValues().apply { put(MediaColumns.IS_PENDING, 0) }, null, null)
            complete = true
            return true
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

    /** Whether this phone has the copy already, for example because the log was lost. */
    fun has(file: SourceFile, folder: String): Boolean {
        val where = "${MediaColumns.RELATIVE_PATH} IN (?, ?) AND ${MediaColumns.DISPLAY_NAME} = ? AND ${MediaColumns.SIZE} = ?"
        val values = arrayOf("$folder/", "${BackupQueue.besides(folder)}/", file.name, "${file.size}")
        val collection: Uri = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        return resolver.query(collection, arrayOf(MediaColumns._ID), where, values, null)
            ?.use { it.moveToFirst() } ?: false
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
    private fun transfer(from: InputStream, to: OutputStream?, onCopied: (Long) -> Unit): ByteArray? {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(ArcivaApi.BUFFER)
        var copied = 0L
        while (true) {
            if (stopped()) return null
            val length = readFile { from.read(buffer) }
            if (length < 0) return digest.digest()
            digest.update(buffer, 0, length)
            to?.write(buffer, 0, length)
            copied += length
            onCopied(copied)
        }
    }
}
