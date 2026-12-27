package io.github.jome92.arciva.backup

import android.Manifest
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns
import android.provider.MediaStore.MediaColumns
import androidx.annotation.RequiresApi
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
    /** In milliseconds. */
    val taken: Long,
    override val added: Long,
    override val albumId: String,
    val albumName: String,
) : GalleryFile {
    override val isCamera = BackupQueue.isCamera(folder, albumName)
    override val origin = BackupQueue.originOf(folder)
    override val key = uri.toString()
    override val version = "$size-$modified"

    override fun open(): InputStream {
        // Android removes the place from what apps read, unless they ask for the original.
        val original = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && mayReadPlaces()) {
            MediaStore.setRequireOriginal(uri)
        } else {
            uri
        }
        return context.contentResolver.openInputStream(original) ?: throw FileNotFoundException(key)
    }

    // Copies that the app has made itself are complete also without it.
    @RequiresApi(Build.VERSION_CODES.Q)
    private fun mayReadPlaces() = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_MEDIA_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED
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
            DATE_TAKEN,
            MediaColumns.DATE_ADDED,
            MediaColumns.RELATIVE_PATH.takeIf { withPath },
        )
        val photos = mutableListOf<PhonePhoto>()
        context.contentResolver.query(
            MediaStore.Files.getContentUri("external"),
            columns.toTypedArray(),
            // Android does not know every RAW format as an image.
            "(${FileColumns.MEDIA_TYPE} IN (?, ?)" +
                (if (withPath) " OR ${MediaColumns.RELATIVE_PATH} LIKE '${BackupQueue.IMPORTS}/%'" else "") +
                ") AND ${MediaColumns.SIZE} > 0",
            arrayOf("${FileColumns.MEDIA_TYPE_IMAGE}", "${FileColumns.MEDIA_TYPE_VIDEO}"),
            "${MediaColumns.DATE_ADDED} DESC",
        )?.use { row ->
            while (row.moveToNext()) {
                val film = row.getInt(1) == FileColumns.MEDIA_TYPE_VIDEO
                val collection = when (row.getInt(1)) {
                    FileColumns.MEDIA_TYPE_VIDEO -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                    FileColumns.MEDIA_TYPE_IMAGE -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                    else -> MediaStore.Files.getContentUri("external")
                }
                val album = row.getString(7) ?: "Phone"
                val folder = if (withPath) row.getString(10)?.trim('/')?.ifEmpty { null } else album
                photos += PhonePhoto(
                    context,
                    ContentUris.withAppendedId(collection, row.getLong(0)),
                    name = row.getString(2) ?: "photo",
                    type = row.getString(3) ?: if (film) "video/mp4" else "image/jpeg",
                    folder = folder,
                    size = row.getLong(4),
                    modified = row.getLong(5),
                    // A picture without a date in it, such as a screenshot, has only that of the file.
                    taken = if (row.isNull(8)) row.getLong(5) * 1_000 else row.getLong(8),
                    added = row.getLong(9) * 1_000,
                    albumId = row.getString(6) ?: "",
                    albumName = album,
                )
            }
        }
        return photos
    }

    /**
     * Quick also with many photos, as it reads one row. Before Android 11, it sees new files, but not
     * changed ones.
     */
    fun newest(): GalleryState? {
        if (!isPermitted()) return null
        val withChanges = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
        val column = if (withChanges) MediaColumns.GENERATION_MODIFIED else FileColumns._ID
        val query = Bundle().apply {
            putString(
                ContentResolver.QUERY_ARG_SQL_SELECTION,
                "${FileColumns.MEDIA_TYPE} IN (${FileColumns.MEDIA_TYPE_IMAGE}, ${FileColumns.MEDIA_TYPE_VIDEO})",
            )
            putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, "$column DESC")
            if (withChanges) putInt(ContentResolver.QUERY_ARG_LIMIT, 1)
        }
        val row = context.contentResolver.query(MediaStore.Files.getContentUri("external"), arrayOf(column), query, null)
        return row?.use { GalleryState(MediaStore.getVersion(context), if (it.moveToFirst()) it.getLong(0) else 0) }
    }

    companion object {
        // Older versions of Android have these columns as well, only without a name for them.
        private const val DATE_TAKEN = "datetaken"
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
    }
}
