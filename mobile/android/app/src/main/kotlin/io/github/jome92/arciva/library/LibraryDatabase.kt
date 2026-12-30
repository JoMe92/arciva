package io.github.jome92.arciva.library

import android.content.Context
import android.database.DatabaseErrorHandler
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteException
import android.database.sqlite.SQLiteOpenHelper
import androidx.annotation.VisibleForTesting
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/**
 * The file of the local library. For edits that no server has, it is the only copy.
 *
 * It writes ahead (WAL), so that the interface can read while a backup writes. With
 * `synchronous=FULL`, what was confirmed is on the disk. A break in the middle of a transaction
 * leaves the rows as they were before it.
 *
 * Android 8 brings SQLite 3.18, so there is no `ON CONFLICT … DO UPDATE` and no `RETURNING`.
 */
class LibraryDatabase @VisibleForTesting constructor(
    context: Context,
    name: String = NAME,
    /** One for each version after the first. They only ever grow. */
    private val upgrades: List<(SQLiteDatabase) -> Unit> = UPGRADES,
    val removed: RemovedFiles = RemovedFiles(File(context.getDatabasePath(name).path + REMOVED)),
) : SQLiteOpenHelper(context, name, null, 1 + upgrades.size, KeepBroken(removed)) {
    init {
        setWriteAheadLoggingEnabled(true)
    }

    override fun onConfigure(db: SQLiteDatabase) = db.execSQL("PRAGMA synchronous = FULL")

    /** Android makes and upgrades the tables in one transaction, so a break leaves the old version. */
    override fun onCreate(db: SQLiteDatabase) {
        // The file is not there, so nobody has found it broken. What was removed counts in the same way.
        removed.databaseIsLost()
        FIRST.forEach(db::execSQL)
        onUpgrade(db, 1, 1 + upgrades.size)
    }

    override fun onUpgrade(db: SQLiteDatabase, from: Int, to: Int) =
        upgrades.subList(from - 1, to - 1).forEach { it(db) }

    /** Android would delete a file that it cannot read. Somebody may still get the edits out of it. */
    private class KeepBroken(private val removed: RemovedFiles) : DatabaseErrorHandler {
        override fun onCorruption(db: SQLiteDatabase) {
            val file = File(db.path)
            try {
                // If it was only about to be opened, Android goes on with the same object.
                if (db.isOpen) db.close()
            } catch (_: SQLiteException) {
                // It is broken, after all.
            }
            removed.databaseIsLost()
            val time = System.currentTimeMillis()
            for (end in listOf("", "-wal", "-shm")) {
                File(file.path + end).takeIf(File::exists)?.renameTo(File("${file.path}$BROKEN$time$end"))
            }
        }
    }

    companion object {
        const val NAME = "library.db"
        private const val BROKEN = ".broken-"
        private const val REMOVED = ".removed"

        @VisibleForTesting
        val UPGRADES = listOf<(SQLiteDatabase) -> Unit>(
            // `dated` is 0 if the date in this file still has to be read, and 1 afterwards. Null if Android knows it.
            {
                it.execSQL("ALTER TABLE places ADD COLUMN dated INTEGER")
                it.execSQL("ALTER TABLE photos ADD COLUMN fileDate INTEGER")
            },
            // Asked with each change of a photo.
            { it.execSQL("CREATE INDEX photosRemoved ON photos (scope) WHERE state = 'removed'") },
            // A file can be in several libraries. Each photo ID belongs to just one of them.
            { db ->
                db.execSQL("ALTER TABLE places RENAME TO oldPlaces")
                db.execSQL(
                    """CREATE TABLE places (
                        photo TEXT NOT NULL,
                        volume TEXT NOT NULL,
                        mediaId INTEGER NOT NULL,
                        folder TEXT,
                        name TEXT,
                        size INTEGER,
                        taken INTEGER,
                        version TEXT,
                        dated INTEGER,
                        PRIMARY KEY (volume, mediaId, photo)
                    )""",
                )
                db.execSQL("INSERT INTO places SELECT * FROM oldPlaces")
                db.execSQL("DROP TABLE oldPlaces")
                db.execSQL("CREATE INDEX placesOfPhoto ON places (photo)")
                // Android may reuse the place of another file. Only this library has seen the change.
                db.execSQL(
                    """CREATE TRIGGER placeOfFile AFTER INSERT ON places BEGIN
                        DELETE FROM places WHERE volume = NEW.volume AND mediaId = NEW.mediaId AND photo <> NEW.photo
                        AND (SELECT scope FROM photos WHERE id = places.photo) = (SELECT scope FROM photos WHERE id = NEW.photo);
                    END""",
                )
                // On taking a library back, the account may already have seen the same file.
                db.execSQL(
                    """CREATE TRIGGER movePlace BEFORE UPDATE OF scope ON photos WHEN OLD.scope <> NEW.scope BEGIN
                        DELETE FROM places WHERE rowid IN (
                            SELECT other.rowid FROM places mine
                            JOIN places other ON other.volume = mine.volume AND other.mediaId = mine.mediaId
                            JOIN photos p ON p.id = other.photo
                            WHERE mine.photo = OLD.id AND p.scope = NEW.scope
                        );
                    END""",
                )
            },
        )

        /** Version 1. Never change it: whoever has it gets only the steps after it. */
        private val FIRST = listOf(
            """CREATE TABLE facts (
                scope TEXT NOT NULL,
                name TEXT NOT NULL,
                value TEXT,
                PRIMARY KEY (scope, name)
            )""",
            """CREATE TABLE photos (
                id TEXT NOT NULL PRIMARY KEY,
                scope TEXT NOT NULL,
                state TEXT NOT NULL,
                sha256 TEXT,
                name TEXT,
                type TEXT,
                size INTEGER,
                width INTEGER,
                height INTEGER,
                taken INTEGER,
                added INTEGER,
                album TEXT,
                kind TEXT,
                rule TEXT,
                replacedBy TEXT,
                onServer INTEGER NOT NULL DEFAULT 0
            )""",
            "CREATE INDEX photosByTime ON photos (scope, state, taken)",
            "CREATE INDEX photosByContent ON photos (scope, sha256)",
            "CREATE INDEX photosReplaced ON photos (replacedBy) WHERE replacedBy IS NOT NULL",
            """CREATE TABLE places (
                photo TEXT NOT NULL,
                volume TEXT NOT NULL,
                mediaId INTEGER NOT NULL,
                folder TEXT,
                name TEXT,
                size INTEGER,
                taken INTEGER,
                version TEXT,
                PRIMARY KEY (volume, mediaId)
            )""",
            "CREATE INDEX placesOfPhoto ON places (photo)",
            """CREATE TABLE projects (
                id TEXT NOT NULL PRIMARY KEY,
                scope TEXT NOT NULL,
                title TEXT,
                dataJson TEXT,
                createdAt INTEGER,
                updatedAt INTEGER,
                confirmed INTEGER NOT NULL DEFAULT 0,
                gone INTEGER NOT NULL DEFAULT 0
            )""",
            "CREATE INDEX projectsOfScope ON projects (scope)",
            """CREATE TABLE inProjects (
                project TEXT NOT NULL,
                photo TEXT NOT NULL,
                rating INTEGER,
                label TEXT,
                flag TEXT,
                editsJson TEXT,
                addedAt INTEGER,
                updatedAt INTEGER,
                PRIMARY KEY (project, photo)
            )""",
            "CREATE INDEX projectsOfPhoto ON inProjects (photo)",
            """CREATE TABLE changes (
                id TEXT NOT NULL PRIMARY KEY,
                scope TEXT NOT NULL,
                kind TEXT NOT NULL,
                project TEXT,
                photo TEXT,
                dataJson TEXT,
                at INTEGER
            )""",
            "CREATE INDEX changesInOrder ON changes (scope, at)",
            "CREATE INDEX changesOfPhoto ON changes (photo)",
        )

        @Volatile
        private var opened: LibraryDatabase? = null

        fun of(context: Context) = opened ?: synchronized(this) {
            opened ?: LibraryDatabase(context.applicationContext).also { opened = it }
        }

        /** Files that could not be read any more, and were put aside. */
        fun broken(context: Context): Int =
            context.getDatabasePath(NAME).run { parentFile?.list { _, file -> file.startsWith(name + BROKEN) && !file.endsWith("-wal") && !file.endsWith("-shm") } }?.size ?: 0
    }
}

/** Tells whether somebody has written since a moment, without holding others up until then. */
object Writers {
    @PublishedApi internal val writing = AtomicInteger()
    @PublishedApi internal val done = AtomicLong()

    /** Null if somebody writes at the moment: nobody knows whether a question saw it. */
    fun now(): Long? = done.get().takeIf { writing.get() == 0 }

    /** Inside of an own transaction, and so after all others. */
    fun nobodySince(moment: Long?) = moment != null && writing.get() == 1 && done.get() == moment

    inline fun <T> busy(action: () -> T): T {
        writing.incrementAndGet()
        try {
            return action()
        } finally {
            done.incrementAndGet()
            writing.decrementAndGet()
        }
    }
}

/**
 * All of it, or nothing. If the phone is full, SQLite may have taken it back already. The second
 * error, that there is no transaction any more, must not hide the first one.
 */
inline fun <T> SQLiteDatabase.inTransaction(action: () -> T): T = Writers.busy {
    beginTransaction()
    var complete = false
    try {
        val result = action()
        setTransactionSuccessful()
        complete = true
        result
    } finally {
        try {
            endTransaction()
        } catch (error: SQLiteException) {
            if (complete) throw error
        }
    }
}
