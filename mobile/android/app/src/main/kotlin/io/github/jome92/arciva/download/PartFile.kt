package io.github.jome92.arciva.download

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import androidx.annotation.RequiresApi
import androidx.core.content.FileProvider
import androidx.core.net.toUri
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

/** A file in the folder for downloads that only this app sees until it is complete. */
abstract class PartFile : Part {
    /** Finds it again after the app has ended. */
    abstract val place: String

    /** Makes it visible. Returns its address for other apps. */
    @Throws(IOException::class)
    abstract fun publish(): Uri

    abstract fun delete()

    protected abstract fun open(): ParcelFileDescriptor

    override val length get() = open().use { it.statSize }

    override fun write(anew: Boolean, fill: (write: (ByteArray, Int) -> Unit) -> Unit) {
        open().use { file ->
            FileOutputStream(file.fileDescriptor).use { out ->
                if (anew) out.channel.truncate(0)
                out.channel.position(out.channel.size())
                fill { bytes, length -> out.write(bytes, 0, length) }
                out.fd.sync()
            }
        }
    }

    companion object {
        /** The one of this download. Null if there is none, or not any more. */
        fun find(context: Context, download: Download): PartFile? {
            val place = download.place ?: return null
            val found = if (place.startsWith("content:")) Pending(context, place.toUri()) else InFolder(context, File(place), download.name)
            return try {
                found.apply { open().close() }
            } catch (_: IOException) {
                null
            } catch (_: RuntimeException) {
                // Somebody has removed it, or Android has: it keeps such files for a week.
                null
            }
        }

        @Throws(IOException::class)
        fun create(context: Context, download: Download): PartFile {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return Pending.create(context, download)
            // The shared folder would need a permission.
            val folder = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: throw IOException("There is no storage.")
            return InFolder(context, File(folder, ".${download.id}.part").apply { createNewFile() }, download.name)
        }
    }

    private class Pending(private val context: Context, private val uri: Uri) : PartFile() {
        override val place = uri.toString()

        override fun open() = context.contentResolver.openFileDescriptor(uri, "rw") ?: throw IOException("The file is gone.")

        override fun publish(): Uri {
            val values = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
            if (context.contentResolver.update(uri, values, null, null) != 1) throw IOException("The file is gone.")
            return uri
        }

        override fun delete() {
            context.contentResolver.delete(uri, null, null)
        }

        companion object {
            @RequiresApi(Build.VERSION_CODES.Q)
            fun create(context: Context, download: Download): PartFile {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, download.name)
                    put(MediaStore.MediaColumns.MIME_TYPE, download.type ?: "application/octet-stream")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val folder = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                val uri = context.contentResolver.insert(folder, values) ?: throw IOException("The phone does not accept the file.")
                return Pending(context, ContentUris.withAppendedId(folder, ContentUris.parseId(uri)))
            }
        }
    }

    private class InFolder(private val context: Context, private val file: File, private val name: String) : PartFile() {
        override val place: String = file.path

        override fun open(): ParcelFileDescriptor =
            ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_WRITE)

        override fun publish(): Uri {
            val (stem, ending) = File(name).run { nameWithoutExtension to extension.let { if (it.isEmpty()) "" else ".$it" } }
            val target = generateSequence(1) { it + 1 }
                .map { File(file.parentFile, if (it == 1) name else "$stem ($it)$ending") }.first { !it.exists() }
            if (!file.renameTo(target)) throw IOException("The file cannot be renamed.")
            return FileProvider.getUriForFile(context, "${context.packageName}.files", target)
        }

        override fun delete() {
            file.delete()
        }
    }
}
