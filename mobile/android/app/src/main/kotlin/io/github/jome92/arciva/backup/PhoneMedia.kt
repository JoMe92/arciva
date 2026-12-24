package io.github.jome92.arciva.backup

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns
import android.provider.MediaStore.MediaColumns
import androidx.core.content.ContextCompat
import java.io.FileNotFoundException
import java.io.InputStream

/** A photo or film in the gallery of the phone. */
class PhonePhoto(
    private val context: Context,
    val uri: Uri,
    override val name: String,
    override val type: String,
    override val folder: String?,
    override val size: Long,
    modified: Long,
    val albumId: String,
    val albumName: String,
) : SourceFile {
    override val key = uri.toString()
    override val version = "$size-$modified"

    override fun open(): InputStream {
        // Android removes the place from what apps read, unless they ask for the original.
        val original = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) MediaStore.setRequireOriginal(uri) else uri
        return context.contentResolver.openInputStream(original) ?: throw FileNotFoundException(key)
    }
}

/** The gallery of the phone. */
class PhoneMedia(private val context: Context) {
    fun isPermitted() = permissions().all {
        ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED
    }

    /** The newest first. Without files that other apps are still writing. */
    fun photos(): List<PhonePhoto> {
        val withPath = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
        val columns = listOfNotNull(
            FileColumns._ID,
            FileColumns.MEDIA_TYPE,
            MediaColumns.DISPLAY_NAME,
            MediaColumns.MIME_TYPE,
            MediaColumns.SIZE,
            MediaColumns.DATE_MODIFIED,
            BUCKET_ID,
            BUCKET_NAME,
            MediaColumns.RELATIVE_PATH.takeIf { withPath },
        )
        val photos = mutableListOf<PhonePhoto>()
        context.contentResolver.query(
            MediaStore.Files.getContentUri("external"),
            columns.toTypedArray(),
            "${FileColumns.MEDIA_TYPE} IN (?, ?) AND ${MediaColumns.SIZE} > 0",
            arrayOf("${FileColumns.MEDIA_TYPE_IMAGE}", "${FileColumns.MEDIA_TYPE_VIDEO}"),
            "${MediaColumns.DATE_ADDED} DESC",
        )?.use { row ->
            while (row.moveToNext()) {
                val film = row.getInt(1) == FileColumns.MEDIA_TYPE_VIDEO
                val collection =
                    if (film) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                val album = row.getString(7) ?: "Phone"
                photos += PhonePhoto(
                    context,
                    ContentUris.withAppendedId(collection, row.getLong(0)),
                    name = row.getString(2) ?: "photo",
                    type = row.getString(3) ?: if (film) "video/mp4" else "image/jpeg",
                    folder = if (withPath) row.getString(8)?.trim('/')?.ifEmpty { null } else album,
                    size = row.getLong(4),
                    modified = row.getLong(5),
                    albumId = row.getString(6) ?: "",
                    albumName = album,
                )
            }
        }
        return photos
    }

    companion object {
        private const val BUCKET_ID = "bucket_id"
        private const val BUCKET_NAME = "bucket_display_name"

        /** What is needed to read photos as they were taken. */
        fun permissions(): List<String> = when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> listOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.ACCESS_MEDIA_LOCATION,
            )
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q -> listOf(
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.ACCESS_MEDIA_LOCATION,
            )
            else -> listOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }

        /** The photos of the chosen albums, or those of the camera if nothing was chosen yet. */
        fun chosen(photos: List<PhonePhoto>, albums: Set<String>?): List<PhonePhoto> =
            photos.filter { if (albums == null) isCamera(it.folder, it.albumName) else it.albumId in albums }

        fun isCamera(folder: String?, album: String) =
            folder == "DCIM/Camera" || (folder == album && album == "Camera")
    }
}
