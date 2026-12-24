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
import io.github.jome92.arciva.backup.PhoneMedia
import io.github.jome92.arciva.backup.SourceFile
import io.github.jome92.arciva.readFile
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.security.MessageDigest

/** Copies files of a card into the gallery of the phone, and compares each copy with the card. */
@RequiresApi(Build.VERSION_CODES.Q)
class PhoneCopies(private val resolver: ContentResolver, private val stopped: () -> Boolean) {
    /** Returns whether the copy is complete, or false if the work was stopped. */
    @Throws(IOException::class, UnreadableFile::class)
    fun copy(file: SourceFile, folder: String, modified: Long, onCopied: (Long) -> Unit): Boolean {
        val values = ContentValues().apply {
            put(MediaColumns.DISPLAY_NAME, file.name)
            put(MediaColumns.MIME_TYPE, typeOnPhone(file))
            put(MediaColumns.RELATIVE_PATH, folder)
            put(MediaColumns.DATE_MODIFIED, modified / 1000)
            // Nobody else sees the file until it is complete.
            put(MediaColumns.IS_PENDING, 1)
        }
        val volume = MediaStore.VOLUME_EXTERNAL_PRIMARY
        val collection = if (file.type.startsWith("video/")) {
            MediaStore.Video.Media.getContentUri(volume)
        } else {
            MediaStore.Images.Media.getContentUri(volume)
        }
        val uri = try {
            resolver.insert(collection, values)
        } catch (error: IllegalArgumentException) {
            // A type that Android does not know.
            throw UnreadableFile(error)
        } ?: throw IOException()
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
        } finally {
            if (!complete) resolver.delete(uri, null, null)
        }
    }

    /** Whether this phone has the copy already, for example because the log was lost. */
    fun has(file: SourceFile, folder: String): Boolean {
        val where = "${MediaColumns.RELATIVE_PATH} = ? AND ${MediaColumns.DISPLAY_NAME} = ? AND ${MediaColumns.SIZE} = ?"
        val collection: Uri = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        return resolver.query(collection, arrayOf(MediaColumns._ID), where, arrayOf("$folder/", file.name, "${file.size}"), null)
            ?.use { it.moveToFirst() } ?: false
    }

    /** If the type does not fit the name, Android adds another extension to it. */
    private fun typeOnPhone(file: SourceFile): String {
        val extension = file.name.substringAfterLast('.').lowercase()
        val kind = file.type.substringBefore('/')
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)?.takeIf { it.startsWith("$kind/") }
            ?: "$kind/x-$extension"
    }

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

    companion object {
        /** A folder of its own for each import, so that the backup knows its project. */
        fun folder(title: String): String {
            val name = title.map { if (it.isLetterOrDigit() || it in " -_.,()&") it else ' ' }
                .joinToString("").trim(' ', '.').take(60).trim().ifEmpty { "Import" }
            return "${PhoneMedia.IMPORTS}/$name"
        }
    }
}
