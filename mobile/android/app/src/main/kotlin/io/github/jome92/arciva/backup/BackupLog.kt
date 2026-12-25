package io.github.jome92.arciva.backup

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import io.github.jome92.arciva.OpenUpload

/** Keeps what the server has of each file, so that a run looks only at what is new. */
class BackupDatabase private constructor(context: Context) : SQLiteOpenHelper(context, "backup.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE files (
                account TEXT NOT NULL,
                file TEXT NOT NULL,
                version TEXT NOT NULL,
                sha256 TEXT,
                size INTEGER,
                asset_id TEXT,
                token TEXT,
                state TEXT NOT NULL,
                reason TEXT,
                PRIMARY KEY (account, file)
            ) WITHOUT ROWID""",
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, from: Int, to: Int) = Unit

    companion object {
        @Volatile
        private var opened: BackupDatabase? = null

        fun of(context: Context) = opened ?: synchronized(this) {
            opened ?: BackupDatabase(context.applicationContext).also { opened = it }
        }
    }
}

class BackupLog(private val database: BackupDatabase, private val account: String) : SentLog {
    class Entry(val version: String, val state: String, val reason: String?)

    private val key = "account = ? AND file = ?"

    /** All files that were looked at, by their key. */
    fun entries(): Map<String, Entry> = database.readableDatabase
        .query("files", arrayOf("file", "version", "state", "reason"), "account = ?", arrayOf(account), null, null, null)
        .use { row ->
            buildMap {
                while (row.moveToNext()) put(row.getString(0), Entry(row.getString(1), row.getString(2), row.getString(3)))
            }
        }

    /** The key and the version of the file that became this photo on the server. */
    fun fileOf(assetId: String): Pair<String, String>? = database.readableDatabase
        .query(
            "files", arrayOf("file", "version"), "account = ? AND asset_id = ? AND state = ?",
            arrayOf(account, assetId, DONE), null, null, null,
        )
        .use { row -> if (row.moveToFirst()) row.getString(0) to row.getString(1) else null }

    /** Tries files again that did not work. */
    fun forgetFailures() {
        database.writableDatabase.delete("files", "account = ? AND state = ?", arrayOf(account, FAILED))
    }

    override fun checksum(file: SourceFile): Checksum? = read(file, "sha256", "size") { Checksum(it.getString(0), it.getLong(1)) }

    override fun keepChecksum(file: SourceFile, checksum: Checksum) {
        val row = ContentValues().apply {
            put("account", account)
            put("file", file.key)
            put("version", file.version)
            put("sha256", checksum.sha256)
            put("size", checksum.size)
            put("state", OPEN)
        }
        // An older version of the file is of no use any more.
        database.writableDatabase.insertWithOnConflict("files", null, row, SQLiteDatabase.CONFLICT_REPLACE)
    }

    override fun upload(file: SourceFile): OpenUpload? =
        read(file, "asset_id", "token") { OpenUpload(it.getString(0), it.getString(1)) }

    override fun keepUpload(file: SourceFile, upload: OpenUpload) = change(file) {
        put("asset_id", upload.assetId)
        put("token", upload.token)
    }

    override fun finish(file: SourceFile) = change(file) {
        put("state", DONE)
        putNull("token")
    }

    /** Without a checksum, for what is only copied. */
    fun keepDone(file: SourceFile) = replace(file, DONE, null)

    override fun fail(file: SourceFile, reason: String) = replace(file, FAILED, reason)

    private fun replace(file: SourceFile, state: String, reason: String?) {
        val row = ContentValues().apply {
            put("account", account)
            put("file", file.key)
            put("version", file.version)
            put("state", state)
            put("reason", reason)
        }
        database.writableDatabase.insertWithOnConflict("files", null, row, SQLiteDatabase.CONFLICT_REPLACE)
    }

    private fun change(file: SourceFile, values: ContentValues.() -> Unit) {
        database.writableDatabase.update("files", ContentValues().apply(values), key, arrayOf(account, file.key))
    }

    private fun <T> read(file: SourceFile, vararg columns: String, make: (android.database.Cursor) -> T): T? =
        database.readableDatabase
            .query("files", columns, "$key AND version = ?", arrayOf(account, file.key, file.version), null, null, null)
            .use { row -> if (row.moveToFirst() && columns.indices.none(row::isNull)) make(row) else null }

    companion object {
        const val OPEN = "open"
        const val DONE = "done"
        const val FAILED = "failed"
    }
}
