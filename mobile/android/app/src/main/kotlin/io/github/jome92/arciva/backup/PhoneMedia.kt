package io.github.jome92.arciva.backup

import android.Manifest
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.database.Cursor
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns
import android.provider.MediaStore.MediaColumns
import android.system.ErrnoException
import android.system.Os
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat
import io.github.jome92.arciva.card.MediaKinds
import io.github.jome92.arciva.library.Spot
import java.io.FileNotFoundException
import java.io.IOException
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
    /** False if Android has no date of the photo, and `taken` is only that of the file. */
    val isDated: Boolean,
    override val added: Long,
    override val albumId: String,
    val albumName: String,
    val spot: Spot,
    /** As it is seen, so after it was turned. 0 if Android does not know it. */
    val width: Int,
    val height: Int,
) : GalleryFile {
    override val isCamera = BackupQueue.isCamera(folder, albumName)
    override val origin = BackupQueue.originOf(folder)
    override val key = uri.toString()
    override val version = "$size-$modified"

    /**
     * Another one after each change of the file itself, also if an app sets back its date: Android
     * writes down the time of the change on its own. Null if it cannot be opened.
     */
    @RequiresApi(Build.VERSION_CODES.R)
    fun state(): String? = try {
        context.contentResolver.openFileDescriptor(uri, "r")?.use {
            val file = Os.fstat(it.fileDescriptor)
            "${file.st_ino} ${file.st_size} ${file.st_mtim} ${file.st_ctim}"
        }
    } catch (_: IOException) {
        null
    } catch (_: SecurityException) {
        null
    } catch (_: ErrnoException) {
        null
    }

    /**
     * The time on the clock of the camera, if Android does not know when the photo was taken: it leaves
     * out dates without a time zone that are far from the date of the file. See [CameraDate] for the
     * tags. Null if there is none. Only what is on this phone is read, and of that not more than the head.
     *
     * A broken file can make Android throw nearly anything here.
     */
    fun cameraDate(): Long? =
        if (!type.startsWith("image/")) {
            null
        } else {
            context.contentResolver.openFileDescriptor(uri, "r")?.use { CameraDate.of(ExifInterface(it.fileDescriptor)::getAttribute) }
        }

    override fun open(): InputStream {
        // Android removes the place from what apps read, unless they ask for the original.
        val original = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && PhoneMedia.mayReadPlaces(context)) {
            MediaStore.setRequireOriginal(uri)
        } else {
            uri
        }
        return context.contentResolver.openInputStream(original) ?: throw FileNotFoundException(key)
    }
}

/** The gallery of the phone. */
class PhoneMedia(context: Context) {
    // What is read lives longer than a screen.
    private val context: Context = context.applicationContext

    fun isPermitted() = permissions().all {
        ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED
    }

    /** From Android 14 on, the user can allow single photos. Then Android shows only these. */
    fun isPartlyPermitted() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && !isPermitted() &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) ==
        PackageManager.PERMISSION_GRANTED

    /** Whether at least some photos may be read. */
    fun mayReadSome() = SOME.any { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }

    /** The newest first. Without files that other apps are still writing. */
    fun photos(): List<PhonePhoto> = photosIfKnown().orEmpty()

    /** Null if Android does not answer. */
    fun photosIfKnown(): List<PhonePhoto>? = all.get(state()) { query("") }

    /** Another one after every change of what [photos] says. Null if nobody can tell. */
    private fun state(): Any? {
        // With only some photos allowed, the user can change them without a change of the list.
        if (!isPermitted()) return null
        val gallery = GalleryState.of(context)
        return gallery.generation?.let { listOf(gallery.version, it, gallery.volumes) }
    }

    /** Only these. Null if Android does not answer. */
    fun read(ids: Collection<Long>): List<PhonePhoto>? =
        ids.chunked(IDS_AT_ONCE).flatMap { query(" AND ${FileColumns._ID} IN (${it.joinToString()})") ?: return null }

    /** What is new or was changed after this state of the list, see [GalleryState.generation]. */
    @RequiresApi(Build.VERSION_CODES.R)
    fun readChanged(since: Long): List<PhonePhoto>? = query(" AND ${MediaColumns.GENERATION_MODIFIED} > $since")

    /** All files with one of these sizes. */
    fun readSizes(sizes: Collection<Long>): List<PhonePhoto>? =
        sizes.chunked(IDS_AT_ONCE).flatMap { query(" AND ${MediaColumns.SIZE} IN (${it.joinToString()})") ?: return null }

    /** The IDs of all photos and films. Much faster than to read what is known about them. */
    fun ids(): Set<Long>? = files(arrayOf(FileColumns._ID), "", null)?.use { row ->
        buildSet { while (row.moveToNext()) add(row.getLong(0)) }
    }

    /** The albums of the camera, without reading every photo. */
    fun cameraAlbums(): Set<String> {
        val withPath = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
        val columns = listOfNotNull(BUCKET_ID, BUCKET_NAME, MediaColumns.RELATIVE_PATH.takeIf { withPath })
        return files(columns.toTypedArray(), "", null, oneOfEach = columns)?.use { row ->
            buildSet {
                while (row.moveToNext()) {
                    val name = row.getString(1) ?: "Phone"
                    val folder = if (withPath) row.getString(2)?.trim('/')?.ifEmpty { null } else name
                    if (BackupQueue.isCamera(folder, name)) add(row.getString(0) ?: "")
                }
            }
        }.orEmpty()
    }

    private fun query(only: String): List<PhonePhoto>? {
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
            MediaColumns.WIDTH,
            MediaColumns.HEIGHT,
            ORIENTATION,
            // Before Android 10, only the path says on which drive a file is.
            if (withPath) MediaColumns.VOLUME_NAME else PATH,
            MediaColumns.RELATIVE_PATH.takeIf { withPath },
        )
        val photos = mutableListOf<PhonePhoto>()
        val answer = files(columns.toTypedArray(), only, "${MediaColumns.DATE_ADDED} DESC") ?: return null
        answer.use { row ->
            while (row.moveToNext()) {
                val film = row.getInt(1) == FileColumns.MEDIA_TYPE_VIDEO
                val collection = when (row.getInt(1)) {
                    FileColumns.MEDIA_TYPE_VIDEO -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                    FileColumns.MEDIA_TYPE_IMAGE -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                    else -> MediaStore.Files.getContentUri("external")
                }
                val turned = row.getInt(12) % 180 != 0
                val album = row.getString(7) ?: "Phone"
                val folder = if (withPath) row.getString(14)?.trim('/')?.ifEmpty { null }?.let(BackupQueue::folderOf) else album
                photos += PhonePhoto(
                    context,
                    ContentUris.withAppendedId(collection, row.getLong(0)),
                    name = row.getString(2) ?: "photo",
                    type = typeOf(row.getString(3), row.getString(2)) ?: if (film) "video/mp4" else "image/jpeg",
                    folder = folder,
                    size = row.getLong(4),
                    modified = row.getLong(5),
                    // A picture without a date in it, such as a screenshot, has only that of the file.
                    taken = if (row.isNull(8)) row.getLong(5) * 1_000 else row.getLong(8),
                    isDated = !row.isNull(8),
                    added = row.getLong(9) * 1_000,
                    albumId = row.getString(6) ?: "",
                    albumName = album,
                    spot = Spot(
                        if (withPath) row.getString(13) ?: MediaStore.VOLUME_EXTERNAL_PRIMARY else GalleryState.volumeOf(row.getString(13)),
                        row.getLong(0),
                    ),
                    width = row.getInt(if (turned) 11 else 10),
                    height = row.getInt(if (turned) 10 else 11),
                )
            }
        }
        return photos
    }

    /** `oneOfEach` leaves out rows with the same values. Before Android 11, all rows come. */
    private fun files(columns: Array<String>, only: String, order: String?, oneOfEach: List<String> = emptyList()): Cursor? {
        // Android does not know every RAW format as an image.
        val where = "(${FileColumns.MEDIA_TYPE} IN (?, ?)" +
            (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) COPIES else "") +
            ") AND ${MediaColumns.SIZE} > 0$only"
        val types = arrayOf("${FileColumns.MEDIA_TYPE_IMAGE}", "${FileColumns.MEDIA_TYPE_VIDEO}")
        val all = MediaStore.Files.getContentUri("external")
        if (oneOfEach.isEmpty() || Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            return context.contentResolver.query(all, columns, where, types, order)
        }
        val how = Bundle().apply {
            putString(ContentResolver.QUERY_ARG_SQL_SELECTION, where)
            putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, types)
            putString(ContentResolver.QUERY_ARG_SQL_GROUP_BY, oneOfEach.joinToString())
        }
        return context.contentResolver.query(all, columns, how, null)
    }

    /**
     * Quick also with many photos, as it reads one row. Before Android 11, it sees new files, but not
     * changed ones.
     */
    fun newest(): GalleryChange? {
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
        return row?.use { GalleryChange(MediaStore.getVersion(context), if (it.moveToFirst()) it.getLong(0) else 0) }
    }

    companion object {
        /** After the app has deleted photos. Android counts new and changed ones only. */
        fun forget() = all.forget()

        /** With 50,000 photos, reading them takes 10 seconds, and the interface asks every few seconds. */
        private val all = Remembered<List<PhonePhoto>>()

        // Older versions of Android have these columns as well, only without a name for them.
        private const val PATH = "_data"
        private const val ORIENTATION = "orientation"
        private const val DATE_TAKEN = "datetaken"
        private const val BUCKET_ID = "bucket_id"
        private const val BUCKET_NAME = "bucket_display_name"

        private const val IDS_AT_ONCE = 500

        private const val COPIES = " OR ${MediaColumns.RELATIVE_PATH} LIKE '${BackupQueue.IMPORTS}/%'" +
            " OR ${MediaColumns.RELATIVE_PATH} LIKE '${BackupQueue.IMPORTS_BESIDES}/%'"

        /** Of a RAW file that it does not know, Android only says that it is a file. */
        private fun typeOf(said: String?, name: String?) =
            said?.takeIf { it.startsWith("image/") || it.startsWith("video/") } ?: name?.let(MediaKinds::typeOf) ?: said

        /** Without it, Android leaves the place out of a photo, and its checksum is another one. */
        fun mayReadPlaces(context: Context) = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_MEDIA_LOCATION) == PackageManager.PERMISSION_GRANTED

        /** One of these is enough for some photos. Which of them exist depends on the version of Android. */
        private val SOME = listOf(
            Manifest.permission.READ_MEDIA_IMAGES,
            Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED,
            Manifest.permission.READ_EXTERNAL_STORAGE,
        )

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
