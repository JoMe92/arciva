package io.github.jome92.arciva.backup

import android.Manifest
import android.content.ContentResolver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.annotation.RequiresApi
import androidx.core.content.ContextCompat
import io.github.jome92.arciva.FilesPlugin
import io.github.jome92.arciva.card.MediaKinds
import java.io.File
import java.io.FileInputStream
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream

/** A file that the user has picked. Its address is not that of the gallery. */
class PickedFile(
    private val context: Context,
    val id: Long,
    val uri: Uri,
    override val name: String,
    override val type: String,
    override val size: Long,
    val pickedAt: Long,
) : SourceFile {
    // The same photo can be picked again for another project.
    override val key = "picked:$id"
    override val version = "$size"
    override val folder: String? = null
    override val origin = FileOrigin.PICKED

    override fun open(): InputStream {
        if (uri.scheme == ContentResolver.SCHEME_FILE) return FileInputStream(uri.path!!)
        return withPlace() ?: context.contentResolver.openInputStream(uri) ?: throw FileNotFoundException(name)
    }

    /** Android removes the place from what apps read, unless they ask for the original in the gallery. */
    private fun withPlace(): InputStream? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !mayReadPlaces()) return null
        return try {
            MediaStore.getMediaUri(context, uri)
                ?.let { context.contentResolver.openInputStream(MediaStore.setRequireOriginal(it)) }
        } catch (_: Exception) {
            // Not a file of the gallery. Without its place is better than not at all.
            null
        }
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private fun mayReadPlaces() = ContextCompat.checkSelfPermission(
        context,
        Manifest.permission.ACCESS_MEDIA_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED
}

/**
 * Files that the user has picked for the backup. They wait here until the server has them, also
 * after a restart of the phone.
 */
class PickedFiles(private val context: Context) {
    private val resolver = context.contentResolver
    private val database = BackupDatabase.of(context)
    private val copies = File(context.noBackupFilesDir, "picked")

    /** Returns how many wait now. `account` is the one of the log. */
    fun keep(uris: List<Uri>, account: String, rule: Rule): Int {
        forgetLostCopies()
        return uris.distinct().count { keep(it, account, rule) }
    }

    private fun keep(uri: Uri, account: String, rule: Rule): Boolean = try {
        val (shown, size) = resolver
            .query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
            ?.use { row ->
                // Not every app answers with the columns that it was asked for.
                val columns = listOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE).map(row::getColumnIndex)
                if (row.moveToFirst()) columns.map { if (it < 0) null else row.getString(it) } else null
            } ?: listOf(null, null)
        val bytes = size?.toLongOrNull() ?: 0
        val name = FilesPlugin.fileName(shown.orEmpty())
        val said = resolver.getType(uri).orEmpty()
        val type = said.takeIf { it.startsWith("image/") || it.startsWith("video/") } ?: MediaKinds.typeOf(name)
        val copy = if (type == null || mayReadLater(uri)) null else copy(uri, bytes)
        if (type != null) {
            val row = ContentValues().apply {
                put("account", account)
                put("uri", "${copy?.let(Uri::fromFile) ?: uri}")
                put("copied", if (copy == null) 0 else 1)
                put("name", name)
                put("type", type)
                put("size", copy?.length() ?: bytes)
                put("project", rule.project)
                put("title", rule.title)
                put("mobile", if (rule.mobileData) 1 else 0)
                put("picked_at", System.currentTimeMillis())
            }
            database.writableDatabase.insertOrThrow("picked", null, row)
        }
        type != null
    } catch (_: IOException) {
        false
    } catch (_: SecurityException) {
        false
    }

    /** Whether Android lets the app read the file also after a restart. */
    private fun mayReadLater(uri: Uri): Boolean {
        // With more of them, Android takes away the oldest ones without a word.
        val most = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) 400 else 100
        if (resolver.persistedUriPermissions.size >= most) return false
        return try {
            resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            true
        } catch (_: SecurityException) {
            false
        }
    }

    private fun copy(uri: Uri, size: Long): File {
        copies.mkdirs()
        if (copies.usableSpace - size < FREE_BYTES) throw IOException("The phone is full.")
        val file = File.createTempFile("picked", null, copies)
        try {
            (resolver.openInputStream(uri) ?: throw FileNotFoundException()).use { from ->
                file.outputStream().use(from::copyTo)
            }
            return file
        } catch (error: IOException) {
            file.delete()
            throw error
        }
    }

    /** The app ended while it copied them. */
    private fun forgetLostCopies() {
        val known = database.readableDatabase.query("picked", arrayOf("uri"), "copied = 1", null, null, null, null)
            .use { row -> buildSet { while (row.moveToNext()) add(Uri.parse(row.getString(0)).path) } }
        copies.listFiles()?.filter { it.path !in known }?.forEach(File::delete)
    }

    fun waiting(account: String): List<Queued> = database.readableDatabase
        .query("picked", COLUMNS, "account = ?", arrayOf(account), null, null, "id")
        .use { row ->
            buildList {
                while (row.moveToNext()) {
                    val file = PickedFile(
                        context, row.getLong(0), Uri.parse(row.getString(1)), row.getString(2), row.getString(3),
                        row.getLong(4), row.getLong(5),
                    )
                    add(Queued(file, null, row.getString(6), row.getString(7), row.getInt(8) != 0, asked = true))
                }
            }
        }

    /** The networks that the files for this server may use: whether mobile data is one. */
    fun networks(origin: String?): Set<Boolean> = database.readableDatabase
        .query(true, "picked", arrayOf("account", "mobile"), null, null, null, null, null, null)
        .use { row ->
            buildSet { while (row.moveToNext()) if (row.getString(0).startsWith("$origin ")) add(row.getInt(1) != 0) }
        }

    fun forget(file: PickedFile, log: BackupLog) {
        database.writableDatabase.delete("picked", "id = ?", arrayOf("${file.id}"))
        log.forget(file)
        if (file.uri.scheme == ContentResolver.SCHEME_FILE) {
            File(file.uri.path!!).delete()
            return
        }
        val others = database.readableDatabase
            .query("picked", arrayOf("id"), "uri = ?", arrayOf("${file.uri}"), null, null, null).use { it.count }
        if (others > 0) return
        try {
            resolver.releasePersistableUriPermission(file.uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: SecurityException) {
            // Android has already taken it away.
            return
        }
    }

    /** Those that arrived right before the app ended, and those that could not be sent for a week. */
    fun tidy(account: String, log: BackupLog) {
        val entries = log.entries()
        val limit = System.currentTimeMillis() - KEPT_MS
        for (file in waiting(account).map { it.file as PickedFile }) {
            val state = entries[file.key]?.state
            if (state == Entry.DONE || (state == Entry.FAILED && file.pickedAt < limit)) forget(file, log)
        }
    }

    private companion object {
        const val FREE_BYTES = 200L * 1024 * 1024
        const val KEPT_MS = 7 * 24 * 60 * 60 * 1000L
        val COLUMNS = arrayOf("id", "uri", "name", "type", "size", "picked_at", "project", "title", "mobile")
    }
}
