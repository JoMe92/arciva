package io.github.jome92.arciva.backup

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import androidx.annotation.VisibleForTesting
import io.github.jome92.arciva.OpenUpload
import io.github.jome92.arciva.SentPhoto

/** Keeps what the server has of each file, so that a run looks only at what is new. */
class BackupDatabase @VisibleForTesting constructor(context: Context, name: String = "backup.db") :
    SQLiteOpenHelper(context, name, null, 2) {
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
        onUpgrade(db, 1, 2)
    }

    /** Android does it in one transaction, so a break leaves the old version. */
    override fun onUpgrade(db: SQLiteDatabase, from: Int, to: Int) {
        if (from >= 2) return
        // Rows from before stay. Nobody knows their project, time and origin any more.
        for (column in listOf(
            "project TEXT",
            "rule TEXT",
            "done_at INTEGER NOT NULL DEFAULT 0",
            "origin TEXT",
            "upload_project TEXT",
            "too_large INTEGER NOT NULL DEFAULT 0",
        )) {
            db.execSQL("ALTER TABLE files ADD COLUMN $column")
        }
        // What a server has said, such as that a project was created.
        db.execSQL(
            """CREATE TABLE confirmed (
                account TEXT NOT NULL,
                what TEXT NOT NULL,
                id TEXT NOT NULL,
                PRIMARY KEY (account, what, id)
            ) WITHOUT ROWID""",
        )
        // Files that the user has picked, until the server has them.
        db.execSQL(
            """CREATE TABLE picked (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account TEXT NOT NULL,
                uri TEXT NOT NULL,
                copied INTEGER NOT NULL,
                name TEXT NOT NULL,
                type TEXT NOT NULL,
                size INTEGER NOT NULL,
                project TEXT,
                title TEXT,
                mobile INTEGER NOT NULL,
                picked_at INTEGER NOT NULL
            )""",
        )
    }

    companion object {
        @Volatile
        private var opened: BackupDatabase? = null

        fun of(context: Context) = opened ?: synchronized(this) {
            opened ?: BackupDatabase(context.applicationContext).also { opened = it }
        }
    }
}

/** `assetId` only if this phone has sent the file. */
class Known(val version: String, val sha256: String?, val assetId: String?, /** Nothing is left to do for the file. */ val done: Boolean = false)

class BackupLog(private val database: BackupDatabase, private val account: String) : BackupMemory {
    private val key = "account = ? AND file = ?"

    /** All files that were looked at, by their key. */
    override fun entries(): Map<String, Entry> = database.readableDatabase
        .query(
            "files", arrayOf("file", "version", "state", "reason", "project", "done_at", "too_large", "sha256"),
            "account = ?", arrayOf(account), null, null, null,
        )
        .use { row ->
            buildMap {
                while (row.moveToNext()) {
                    val entry = Entry(
                        row.getString(1), row.getString(2), row.getString(3), row.getString(4), row.getLong(5),
                        row.getInt(6) != 0, row.getString(7),
                    )
                    put(row.getString(0), entry)
                }
            }
        }

    /** What is known of the present version of each file, by its key. With `files`, only of these. */
    fun known(files: Collection<String>): Map<String, Known> =
        files.chunked(500).flatMap { some ->
            known(" AND file IN (${some.joinToString { "?" }})", some).entries
        }.associate { it.toPair() }

    fun known(): Map<String, Known> = known("", emptyList())

    private fun known(only: String, values: List<String>): Map<String, Known> = database.readableDatabase
        .query(
            "files", arrayOf("file", "version", "sha256", "asset_id", "state"), "account = ?$only", arrayOf(account, *values.toTypedArray()),
            null, null, null,
        )
        .use { row ->
            buildMap {
                while (row.moveToNext()) {
                    // An upload that has only begun may still get another ID.
                    val done = row.getString(4) == Entry.DONE
                    put(row.getString(0), Known(row.getString(1), row.getString(2), if (done) row.getString(3) else null, done))
                }
            }
        }

    /** The key and the version of each file that became this photo on the server. Copies are one photo. */
    fun filesOf(assetId: String): List<Pair<String, String>> = database.readableDatabase
        .query(
            "files", arrayOf("file", "version"), "account = ? AND asset_id = ? AND state = ?",
            arrayOf(account, assetId, Entry.DONE), null, null, null,
        )
        .use { row -> buildList { while (row.moveToNext()) add(row.getString(0) to row.getString(1)) } }

    /** Only an upload that this phone began has left the ID of a photo, also in older versions. */
    override fun sentByPhone(): List<SentFile> = database.readableDatabase
        .query(
            "files", arrayOf("file", "version", "asset_id", "sha256"),
            "account = ? AND state = ? AND asset_id IS NOT NULL AND sha256 IS NOT NULL AND (origin IS NULL OR origin = ?)",
            arrayOf(account, Entry.DONE, FileOrigin.GALLERY.name), null, null, null,
        )
        .use { row ->
            buildList {
                while (row.moveToNext()) {
                    add(SentFile(row.getString(0), row.getString(1), SentPhoto(row.getString(2), row.getString(3))))
                }
            }
        }

    /** Tries files again that did not work. */
    fun forgetFailures() {
        database.writableDatabase.delete("files", "account = ? AND state = ?", arrayOf(account, Entry.FAILED))
    }

    /** The library of this account is removed from the phone. */
    fun forgetAll() {
        for (table in listOf("files", "confirmed")) database.writableDatabase.delete(table, "account = ?", arrayOf(account))
    }

    fun forget(file: SourceFile) {
        database.writableDatabase.delete("files", key, arrayOf(account, file.key))
    }

    override fun checksum(file: SourceFile): Checksum? = read(file, "sha256", "size") { Checksum(it.getString(0), it.getLong(1)) }

    override fun keepChecksum(file: SourceFile, checksum: Checksum) {
        // An older version of the file is of no use any more.
        replace(file, Entry.OPEN) {
            put("sha256", checksum.sha256)
            put("size", checksum.size)
        }
    }

    override fun upload(file: SourceFile): OpenUpload? {
        val upload = read(file, "asset_id", "token") { OpenUpload(it.getString(0), it.getString(1)) }
        return upload?.copy(project = read(file, "upload_project") { it.getString(0) })
    }

    override fun keepUpload(file: SourceFile, upload: OpenUpload) = change(file) {
        put("asset_id", upload.assetId)
        put("token", upload.token)
        put("upload_project", upload.project)
    }

    override fun finish(file: SourceFile, project: String?) {
        // Whoever puts an old photo into a project has not backed it up only now.
        val known = read(file, "state", "done_at") { if (it.getString(0) == Entry.DONE) it.getLong(1) else 0 } ?: 0
        change(file) {
            put("state", Entry.DONE)
            putNull("token")
            putNull("upload_project")
            put("project", project)
            put("rule", file.rule)
            put("origin", file.origin.name)
            put("done_at", if (known > 0) known else System.currentTimeMillis())
        }
    }

    /** For a copy on this phone. `place` names it, see `PhoneCopies`, and is in [Known.assetId] later. */
    fun keepCopy(file: SourceFile, place: String) = replace(file, Entry.DONE) {
        put("asset_id", place)
        put("done_at", System.currentTimeMillis())
    }

    override fun fail(file: SourceFile, reason: String, tooLarge: Boolean) = replace(file, Entry.FAILED) {
        put("reason", reason)
        put("too_large", if (tooLarge) 1 else 0)
    }

    private fun replace(file: SourceFile, state: String, values: ContentValues.() -> Unit) {
        val row = ContentValues().apply {
            put("account", account)
            put("file", file.key)
            put("version", file.version)
            put("state", state)
            put("rule", file.rule)
            put("origin", file.origin.name)
            values()
        }
        database.writableDatabase.insertWithOnConflict("files", null, row, SQLiteDatabase.CONFLICT_REPLACE)
    }

    private fun change(file: SourceFile, values: ContentValues.() -> Unit) {
        database.writableDatabase.update("files", ContentValues().apply(values), key, arrayOf(account, file.key))
    }

    private fun <T> read(file: SourceFile, vararg columns: String, make: (Cursor) -> T): T? =
        database.readableDatabase
            .query("files", columns, "$key AND version = ?", arrayOf(account, file.key, file.version), null, null, null)
            .use { row -> if (row.moveToFirst() && columns.indices.none(row::isNull)) make(row) else null }

    private val made by lazy { confirmed(MADE) }
    private val gone by lazy { confirmed(GONE) }

    override fun isMade(project: String) = project in made
    override fun isGone(project: String) = project in gone

    override fun keepMade(project: String) {
        if (made.add(project)) confirm(MADE, project)
    }

    override fun keepGone(project: String) {
        if (gone.add(project)) confirm(GONE, project)
    }

    /** The user has chosen it for a rule, so it counts as new. */
    fun forgetGone(project: String) {
        if (!isGone(project)) return
        for (what in listOf(MADE, GONE)) {
            database.writableDatabase.delete("confirmed", "account = ? AND what = ? AND id = ?", arrayOf(account, what, project))
        }
        made -= project
        gone -= project
    }

    override var marked: Boolean
        get() = confirmed(MARKED).isNotEmpty()
        set(value) = set(MARKED, value)

    override var seen: Boolean
        get() = confirmed(SEEN).isNotEmpty()
        set(value) = set(SEEN, value)

    private fun set(what: String, value: Boolean) {
        if (value) {
            confirm(what, "")
        } else {
            database.writableDatabase.delete("confirmed", "account = ? AND what = ?", arrayOf(account, what))
        }
    }

    private fun confirmed(what: String): MutableSet<String> = database.readableDatabase
        .query("confirmed", arrayOf("id"), "account = ? AND what = ?", arrayOf(account, what), null, null, null)
        .use { row -> buildSet { while (row.moveToNext()) add(row.getString(0)) }.toMutableSet() }

    private fun confirm(what: String, id: String) {
        val row = ContentValues().apply {
            put("account", account)
            put("what", what)
            put("id", id)
        }
        database.writableDatabase.insertWithOnConflict("confirmed", null, row, SQLiteDatabase.CONFLICT_IGNORE)
    }

    companion object {
        private const val MADE = "project-made"
        private const val GONE = "project-gone"
        private const val MARKED = "marked"
        private const val SEEN = "seen"

        /** The log of one account on one server. */
        fun of(context: Context, origin: String?, account: String) =
            BackupLog(BackupDatabase.of(context), "$origin $account")
    }
}
