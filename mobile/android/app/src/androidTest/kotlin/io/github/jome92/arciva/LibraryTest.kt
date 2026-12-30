package io.github.jome92.arciva

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteDiskIOException
import android.database.sqlite.SQLiteException
import android.database.sqlite.SQLiteFullException
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.jome92.arciva.backup.BackupDatabase
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.Checksum
import io.github.jome92.arciva.backup.GalleryState
import io.github.jome92.arciva.backup.PhoneLibrary
import io.github.jome92.arciva.backup.PhoneMedia
import io.github.jome92.arciva.backup.PhonePhoto
import io.github.jome92.arciva.backup.RuleOwners
import io.github.jome92.arciva.backup.SourceFile
import io.github.jome92.arciva.backup.FileOrigin
import io.github.jome92.arciva.library.BackupLibrary
import io.github.jome92.arciva.library.GalleryCompare
import io.github.jome92.arciva.library.GalleryItem
import io.github.jome92.arciva.library.GalleryView
import io.github.jome92.arciva.library.Library
import io.github.jome92.arciva.library.LibraryDatabase
import io.github.jome92.arciva.library.LibraryStore
import io.github.jome92.arciva.library.PhotoRow
import io.github.jome92.arciva.library.PlaceRow
import io.github.jome92.arciva.library.Refused
import io.github.jome92.arciva.library.RemovedFile
import io.github.jome92.arciva.library.Renamed
import io.github.jome92.arciva.library.Said
import io.github.jome92.arciva.library.Spot
import io.github.jome92.arciva.library.Statement
import io.github.jome92.arciva.library.inTransaction
import java.io.File
import java.io.IOException
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** The file of the local library, on the SQLite of a phone. */
@RunWith(AndroidJUnit4::class)
class LibraryTest {
    private val context: Context = InstrumentationRegistry.getInstrumentation().targetContext
    private lateinit var database: LibraryDatabase
    private lateinit var store: LibraryStore

    @Before
    fun open() {
        delete()
        database = LibraryDatabase(context, NAME)
        store = LibraryStore(database)
    }

    @After
    fun close() {
        database.close()
        delete()
    }

    private fun delete() {
        context.getDatabasePath(NAME).parentFile?.listFiles { file -> file.name.startsWith("library-test") }?.forEach(File::delete)
    }

    private fun run(sql: String, vararg values: Any?) = store.run(listOf(Statement.of(sql) to values.toList())).getJSONObject(0)
    private fun rows(sql: String, vararg values: Any?): JSONArray = run(sql, *values).getJSONArray("rows")
    private fun one(sql: String, vararg values: Any?): Any = rows(sql, *values).getJSONObject(0).let { it.get(it.keys().next()) }
    private fun count(table: String) = one("SELECT count(*) FROM $table") as Long

    private fun photo(id: String, scope: String = "", sha256: String? = null, state: String = "here", onServer: Int = 0, added: Int = 1) =
        run("INSERT INTO photos (id, scope, state, sha256, name, onServer, added) VALUES (?, ?, ?, ?, ?, ?, ?)", id, scope, state, sha256, "$id.jpg", onServer, added)

    private fun mark(photo: String, project: String, rating: Int?, label: String?, edits: String?, at: Long) = run(
        "INSERT INTO inProjects (project, photo, rating, label, editsJson, addedAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)",
        project, photo, rating, label, edits, at, at,
    )

    private fun change(id: String, photo: String, scope: String = "", data: String = "{}") =
        run("INSERT INTO changes (id, scope, kind, project, photo, dataJson, at) VALUES (?, ?, 'rating', 'p', ?, ?, 1)", id, scope, photo, data)

    @Test
    fun valuesKeepTheirKind() {
        val answer = run("INSERT INTO photos (id, scope, state, name, size, onServer) VALUES (?, ?, ?, ?, ?, ?)", "a", "", "here", "'; DROP TABLE photos; --", 5_000_000_000L, true)
        assertEquals(1, answer.getInt("changed"))
        val row = rows("SELECT name, size, onServer, sha256, 0.5 AS half FROM photos WHERE ? = 1 LIMIT ?", 1, 10).getJSONObject(0)
        assertEquals("'; DROP TABLE photos; --", row.getString("name"))
        assertEquals(5_000_000_000L, row.getLong("size"))
        assertEquals(1, row.getInt("onServer"))
        assertTrue(row.isNull("sha256"))
        assertEquals(0.5, row.getDouble("half"), 0.0)
        assertEquals(2, run("WITH a AS (SELECT 1 AS x UNION SELECT 2) INSERT INTO facts SELECT '', x, x FROM a").getInt("changed"))
        assertThrows(Refused::class.java) { run("SELECT ?", JSONObject()) }
    }

    @Test
    fun allStepsOrNone() {
        val steps = listOf(
            Statement.of("INSERT INTO facts (scope, name, value) VALUES ('', 'a', '1')") to emptyList<Any?>(),
            Statement.of("INSERT INTO nowhere VALUES (1)") to emptyList(),
        )
        assertThrows(SQLiteException::class.java) { store.run(steps) }
        assertEquals(0L, count("facts"))
        // The connection is fine afterwards.
        store.keepFact("", "a", "2")
        assertEquals("2", store.fact("", "a"))
    }

    @Test
    fun nothingLeavesTheFile() {
        val other = File(context.cacheDir, "library-other.db")
        for (sql in listOf("ATTACH DATABASE '${other.path}' AS x", "VACUUM INTO '${other.path}'", "PRAGMA synchronous = OFF", "SELECT load_extension('x')", "SELECT 1; DROP TABLE photos")) {
            assertThrows(sql, Refused::class.java) { run(sql) }
        }
        assertFalse(other.exists())
        // Behind the first check, SQLite itself refuses to change the tables.
        assertThrows(SQLiteException::class.java) { run("DELETE FROM sqlite_master") }
        assertEquals(0L, count("photos"))
    }

    @Test
    fun writesReachTheDiskBeforeTheyAreConfirmed() {
        val db = database.writableDatabase
        assertTrue(db.isWriteAheadLoggingEnabled)
        db.inTransaction {
            assertEquals("synchronous=FULL", 2L, db.compileStatement("PRAGMA synchronous").use { it.simpleQueryForLong() })
        }
    }

    /** What is on the disk while a transaction is open is what a phone finds after a kill. */
    @Test
    fun aKillInTheMiddleOfAWriteLeavesTheRowsOfBefore() {
        store.keepFact("", "before", "1")
        val file = context.getDatabasePath(NAME)
        val db = database.writableDatabase
        db.inTransaction {
            // More than fits into memory, so that a part of it is written already.
            db.compileStatement("INSERT INTO facts (scope, name, value) VALUES ('', ?, ?)").use {
                for (number in 1..30_000) {
                    it.bindString(1, "$number")
                    it.bindString(2, "x".repeat(200))
                    it.executeInsert()
                }
            }
            db.execSQL("DELETE FROM facts WHERE name = 'before'")
            for (end in listOf("", "-wal", "-shm")) File(file.path + end).copyTo(File("${context.getDatabasePath(KILLED).path}$end"), overwrite = true)
        }
        assertTrue("nothing was written yet", File("${context.getDatabasePath(KILLED).path}-wal").length() > 1_000_000)
        LibraryDatabase(context, KILLED).use { killed ->
            assertEquals("1", LibraryStore(killed).fact("", "before"))
            assertEquals(1L, killed.readableDatabase.compileStatement("SELECT count(*) FROM facts").use { it.simpleQueryForLong() })
            assertTrue(killed.readableDatabase.isDatabaseIntegrityOk)
        }
        assertEquals(30_000L, count("facts"))
    }

    @Test
    fun aFullPhoneIsAClearErrorAndLosesNothing() {
        store.keepFact("", "before", "1")
        val db = database.writableDatabase
        // Inside a transaction, it counts for the connection that writes.
        val usual = db.inTransaction { db.maximumSize.also { db.maximumSize = File(db.path).length() + 100_000 } }
        val steps = (1..200).map { Statement.of("INSERT INTO facts (scope, name, value) VALUES ('', ?, ?)") to listOf<Any?>("$it", "x".repeat(2_000)) }
        assertThrows(SQLiteFullException::class.java) { store.run(steps) }
        assertEquals(1L, count("facts"))
        assertEquals("1", store.fact("", "before"))
        // As soon as there is space, it goes on.
        db.inTransaction { db.maximumSize = usual }
        store.run(steps)
        assertEquals(201L, count("facts"))
    }

    @Test
    fun anUpgradeKeepsTheRowsAndABreakTheOldVersion() {
        photo("a")
        change("1", "a")
        database.close()
        val add = { db: SQLiteDatabase -> db.execSQL("ALTER TABLE photos ADD COLUMN later TEXT") }
        val fail = { db: SQLiteDatabase ->
            db.execSQL("DELETE FROM changes")
            db.execSQL("NOT A STATEMENT")
        }
        val before = LibraryDatabase.UPGRADES
        assertThrows(SQLiteException::class.java) { LibraryDatabase(context, NAME, before + add + fail).use { it.writableDatabase } }
        LibraryDatabase(context, NAME).use {
            assertEquals(1 + before.size, it.readableDatabase.version)
            assertEquals(1, LibraryStore(it).counts("").waiting)
        }
        LibraryDatabase(context, NAME, before + add).use {
            assertEquals(2 + before.size, it.writableDatabase.version)
            it.writableDatabase.execSQL("UPDATE photos SET later = 'x'")
            assertEquals(listOf(1, 1), LibraryStore(it).counts("").run { listOf(photos, waiting) })
        }
        // An older app does not touch what a newer one has made.
        assertThrows(SQLiteException::class.java) { LibraryDatabase(context, NAME).use { it.readableDatabase } }
        LibraryDatabase(context, NAME, before + add).use { assertEquals(1, LibraryStore(it).counts("").waiting) }
    }

    /** The tables of 0.55.1, with photos that wait and photos that the server has. */
    @Test
    fun theLibraryOfAnEarlierVersionStaysAsItIs() {
        val old = LibraryDatabase(context, OLDER, emptyList())
        val before = LibraryStore(old)
        fun put(sql: String, vararg values: Any?) = before.run(listOf(Statement.of(sql) to values.toList()))
        for (id in 1L..20L) {
            put(
                "INSERT INTO photos (id, scope, state, sha256, name, type, size, width, height, taken, added, album, rule, onServer)" +
                    " VALUES (?, 's a', 'here', ?, ?, 'image/jpeg', ?, 4, 3, ?, ?, '7', 'r', ?)",
                "photo-$id", if (id <= 10) "sum-$id" else null, "$id.jpg", id, id, id, id <= 10,
            )
            put(
                "INSERT INTO places (photo, volume, mediaId, folder, name, size, taken, version) VALUES (?, 'external_primary', ?, 'DCIM/Camera', ?, ?, ?, ?)",
                "photo-$id", id, "$id.jpg", id, id, "$id-1",
            )
        }
        put("INSERT INTO inProjects (project, photo, rating, editsJson) VALUES ('p', 'photo-12', 5, '{\"quick_fix\":{\"a\":1}}')")
        put("INSERT INTO changes (id, scope, kind, project, photo, at) VALUES ('c', 's a', 'phone-edits', 'p', 'photo-12', 1)")
        put("INSERT INTO facts (scope, name, value) VALUES ('s a', 'rules', '[]')")
        fun all(store: LibraryStore) = listOf("photos", "inProjects", "changes", "facts").map { table ->
            val names = if (table == "photos") "id, state, sha256, taken, added, rule, onServer" else "*"
            store.run(listOf(Statement.of("SELECT $names FROM $table ORDER BY 1, 2") to emptyList<Any?>())).toString()
        }
        val rows = all(before)
        old.close()

        val view = GalleryView(complete = true, stable = true, setOf("external_primary"))
        // Android has no date for each second one.
        val items = (1L..20L).map {
            GalleryItem("$it", Spot("external_primary", it), "DCIM/Camera", "$it.jpg", "image/jpeg", it, "$it-1", it, it, 4, 3, "7", null, "r", isDated = it % 2 == 0L)
        }
        fun look(store: LibraryStore) = store.update("s a") { GalleryCompare(items, it.photos, it.places, view, emptyMap(), it.others, LibraryStore::newId).plan() }.first
        LibraryDatabase(context, OLDER).use { now ->
            val store = LibraryStore(now)
            assertEquals(rows, all(store))
            // Nobody knows yet which dates are missing, so no file is read before the next look.
            assertEquals(0, store.undated("s a").size)
            val plan = look(store)
            assertEquals(listOf(0, 0, 0, 0), plan.run { listOf(added, gone, back, replaced) })
            assertEquals(emptyList<GalleryItem>(), plan.unread)
            assertEquals(rows, all(store))
            assertEquals(10, store.undated("s a").size)
            store.keepDates("s a", store.undated("s a").take(4).associateWith { 1_000L + it.spot.mediaId })
        }
        // The app has ended in the middle. The rest is still to be read, and what was read stays.
        LibraryDatabase(context, OLDER).use { now ->
            val store = LibraryStore(now)
            assertEquals(6, store.undated("s a").size)
            val read = store.photos("s a").filter { it.fileDate != null }
            assertEquals(4, read.size)
            assertTrue(read.all { it.taken == 1_000L + it.fileDate!! })
            assertTrue(look(store).isEmpty)
            assertEquals(6, store.undated("s a").size)
        }
    }

    @Test
    fun anUpgradeKeepsThePlaceAndItsDateWhenAnotherLibrarySeesTheFile() {
        val file = item(1, "a.jpg")
        val before = LibraryDatabase(context, OLDER, LibraryDatabase.UPGRADES.take(2)).use { old ->
            val previous = LibraryStore(old)
            look(previous, "s a", file)
            val place = previous.places("s a").single()
            assertTrue(previous.keepDates("s a", mapOf(place to 123L)))
            previous.places("s a").single()
        }
        LibraryDatabase(context, OLDER).use { now ->
            val current = LibraryStore(now)
            look(current, "", file)
            assertEquals(before, current.places("s a").single())
            assertEquals(true, before.isRead)
            assertEquals(123L, current.find("s a", file.spot, file.version, null)!!.taken)
            assertEquals(file.spot, current.places("").single().spot)
            val index = "SELECT count(*) FROM sqlite_master WHERE type = 'index' AND name = 'placesOfPhoto' AND tbl_name = 'places'"
            assertEquals(1L, now.readableDatabase.compileStatement(index).use { it.simpleQueryForLong() })
        }
    }

    @Test
    fun aBrokenFileIsPutAside() {
        photo("a")
        database.close()
        val file = context.getDatabasePath(NAME)
        File(file.path + "-wal").delete()
        file.writeBytes(ByteArray(8_192) { 7 })
        LibraryDatabase(context, NAME).use { assertEquals(0, LibraryStore(it).counts("").photos) }
        assertTrue(file.parentFile!!.list()!!.any { it.startsWith("$NAME.broken-") })
    }

    private fun item(id: Long, name: String, sha256: String? = null) = GalleryItem(
        "$id", Spot("external_primary", id), "DCIM/Camera", name, "image/jpeg", id, "$id-1", id, id, 4, 3, "7", null, "r", sha256,
    )

    /** As the look at the gallery does it, with these files. */
    private fun look(store: LibraryStore, scope: String, vararg items: GalleryItem) {
        val rows = store.rows(scope)
        val view = GalleryView(complete = true, stable = true, volumes = setOf("external_primary"))
        assertNotNull(store.write(scope, rows, GalleryCompare(items.toList(), rows.photos, rows.places, view, newId = LibraryStore::newId).plan()))
    }

    private fun states(store: LibraryStore, scope: String) = store.photos(scope).associate { it.name to it.state }

    @Test
    fun theSameFileHasItsOwnPhotoInEachLibraryEvenWithoutAChecksum() {
        val file = item(1, "a.jpg")
        val scopes = listOf("s a", "", "s b")
        for (scope in scopes) look(store, scope, file)
        fun id(scope: String) = store.find(scope, file.spot, file.version, null)!!.id
        val (cloud, phone, other) = scopes.map(::id)
        assertEquals(3, setOf(cloud, phone, other).size)

        run("UPDATE places SET dated = 0")
        val here = store.undated("").single()
        assertFalse(store.keepDates("s a", mapOf(here to 12L)))
        assertTrue(store.keepDates("", mapOf(here to 12L)))
        assertEquals(listOf(1, 0, 1), scopes.map { store.undated(it).size })
        run("UPDATE photos SET state = 'removed' WHERE scope = ''")
        assertEquals(listOf(emptySet(), setOf(file.spot), emptySet()), scopes.map { store.removed(it) })

        // The server gives the upload another ID, then recognises a second file as the same photo.
        store.follow("s a", listOf(Said(cloud, ONE, "here", true)))
        photo(TWO, scope = "s a")
        place(TWO, 2)
        store.follow("s a", listOf(Said(TWO, ONE, "here", true)))
        assertEquals(listOf(ONE, phone, other), scopes.map(::id))
        assertEquals(setOf(1L, 2L), store.placesOf("s a", ONE).map { it.spot.mediaId }.toSet())
    }

    @Test
    fun movingAndReplacingAFileChangesOnlyTheLibraryThatSawIt() {
        val file = item(1, "a.jpg", "first")
        look(store, "", file)
        val original = store.places("").single()
        val copy = item(2, "copy.jpg", "first")
        look(store, "s a", file, copy)
        val cloud = store.photoAt("s a", file.spot)!!
        look(store, "s a", copy)
        assertNull(store.photoAt("s a", file.spot))
        assertEquals(cloud, store.photoAt("s a", copy.spot))
        assertEquals(original, store.places("").single())

        // Android now gives the same place to a different file.
        look(store, "s a", file, copy)
        val changed = GalleryItem("1", file.spot, file.folder, "b.jpg", file.type, 99, "1-2", 12, 12, 4, 3, "7", null, "r", "second")
        look(store, "s a", changed, copy)
        val next = store.places("s a").single { it.spot == file.spot }
        assertTrue(next.photo != cloud)
        assertEquals(changed.version, next.version)
        assertEquals(original, store.places("").single())
    }

    private fun breakFile() {
        database.close()
        val file = context.getDatabasePath(NAME)
        File(file.path + "-wal").delete()
        file.writeBytes(ByteArray(8_192) { 7 })
    }

    /** The backup would send them otherwise, and nobody could say any more which ones they were. */
    @Test
    fun whatWasRemovedStaysRemovedIfTheFileBreaks() {
        val files = arrayOf(item(1, "a.jpg"), item(2, "b.jpg"), item(3, "c.jpg"))
        look(store, "", *files)
        look(store, "server other", *files.map { GalleryItem("${it.key}+", Spot("external_primary", it.spot.mediaId + 10), it.folder, it.name, it.type, it.size, it.version, it.taken, it.added, 4, 3, "7", null, "r") }.toTypedArray())
        run("UPDATE photos SET state = 'removed' WHERE scope = '' AND name IN ('a.jpg', 'c.jpg')")
        run("UPDATE photos SET state = 'here' WHERE scope = '' AND name = 'c.jpg'")
        // An account takes the library over, as the interface does it.
        run("UPDATE photos SET scope = 'server me' WHERE scope = ''")
        breakFile()
        LibraryDatabase(context, NAME).use { new ->
            val after = LibraryStore(new)
            assertEquals(0, after.counts("server me").photos)
            // Before anybody has looked at the gallery.
            assertEquals(setOf(1L), after.removed("server me").map { it.mediaId }.toSet())
            assertTrue(after.hasLost("server me"))
            for (scope in listOf("", "server other")) assertEquals(emptySet<Spot>() to false, after.removed(scope) to after.hasLost(scope))
            look(after, "server me", *files)
            assertEquals(mapOf("a.jpg" to "removed", "b.jpg" to "here", "c.jpg" to "here"), states(after, "server me"))
            assertEquals(setOf(1L), after.removed("server me").map { it.mediaId }.toSet())
            assertFalse(after.hasLost("server me"))
            // The user brings it back, and that counts.
            after.run(listOf(Statement.of("UPDATE photos SET state = 'here'") to emptyList()))
            assertEquals(emptySet<Spot>(), after.removed("server me"))
        }
        breakFile()
        LibraryDatabase(context, NAME).use { new ->
            val after = LibraryStore(new)
            look(after, "server me", *files)
            assertEquals(setOf("here"), states(after, "server me").values.toSet())
        }
    }

    @Test
    fun aPhotoIsOnlyRemovedIfTheListCanBeWritten() {
        look(store, "", item(1, "a.jpg"))
        val inTheWay = File(context.getDatabasePath(NAME).path + ".removed.new")
        assertTrue(inTheWay.mkdirs())
        try {
            assertThrows(SQLiteDiskIOException::class.java) { run("UPDATE photos SET state = 'removed'") }
            assertEquals(mapOf("a.jpg" to "here"), states(store, ""))
        } finally {
            inTheWay.delete()
        }
        run("UPDATE photos SET state = 'removed'")
        assertEquals(mapOf("a.jpg" to "removed"), states(store, ""))
    }

    /** What the list says once the library is gone, by the numbers of the files. */
    private fun lostAfterABreak(vararg scopes: String): List<Set<Long>> {
        breakFile()
        return LibraryDatabase(context, NAME).use { new ->
            val after = LibraryStore(new)
            scopes.map { scope -> after.removed(scope).map { it.mediaId }.toSet() }
        }
    }

    private val abort = Statement.of("INSERT INTO photos (id) VALUES ('without a scope')") to emptyList<Any?>()
    private fun setState(state: String, name: String) = Statement.of("UPDATE photos SET state = ? WHERE name = ?") to listOf(state, name)

    @Test
    fun aWriteThatIsAbortedChangesNothingInTheList() {
        look(store, "", item(1, "a.jpg"), item(2, "b.jpg"), item(3, "c.jpg"))
        store.run(listOf(setState("removed", "a.jpg")))
        assertThrows(SQLiteException::class.java) { store.run(listOf(setState("removed", "b.jpg"), abort)) }
        assertThrows(SQLiteException::class.java) { store.run(listOf(setState("here", "a.jpg"), abort)) }
        assertEquals(setOf(1L), database.removed.now.getValue("").map { it.spot.mediaId }.toSet())
        // The list was written, and then the library could not be. The next change corrects it.
        val c = RemovedFile(Spot("external_primary", 3), "c.jpg", "3-1")
        database.removed.keep(mapOf("" to database.removed.now.getValue("") + c))
        store.run(listOf(setState("removed", "b.jpg")))
        assertEquals(listOf(setOf(1L, 2L)), lostAfterABreak(""))
    }

    @Test
    fun aNewLibraryKnowsWhatWasRemovedBefore() {
        look(store, "", item(1, "a.jpg"), item(2, "b.jpg"))
        store.run(listOf(setState("removed", "a.jpg")))
        // The file is not broken but gone, so Android just makes a new one.
        database.close()
        for (end in listOf("", "-wal", "-shm")) File(context.getDatabasePath(NAME).path + end).delete()
        LibraryDatabase(context, NAME).use { new ->
            val after = LibraryStore(new)
            // A write before anybody has looked at the gallery.
            after.run(listOf(Statement.of("INSERT INTO photos (id, scope, state) VALUES ('other', '', 'here')") to emptyList()))
            assertEquals(setOf(1L), after.removed("").map { it.mediaId }.toSet())
            look(after, "", item(1, "a.jpg"), item(2, "b.jpg"))
            // The row without a file is gone.
            assertEquals(mapOf("a.jpg" to "removed", "b.jpg" to "here", "" to "gone"), after.photos("").associate { it.name to it.state })
            after.run(listOf(setState("removed", "b.jpg")))
        }
        // And once more, after a write in the new one.
        assertEquals(listOf(setOf(1L, 2L)), lostAfterABreak(""))
    }

    /** After a break, the user reads a file with edits. Its rows know the content of removed photos. */
    @Test
    fun aRowThatWaitsForItsFileDoesNotBringARemovedPhotoBack() {
        fun files() = arrayOf(item(1, "a.jpg", "sum-a"), item(2, "b.jpg", "sum-b"))
        look(store, "server me", *files())
        run("UPDATE photos SET state = 'removed' WHERE name = 'a.jpg'")
        breakFile()
        LibraryDatabase(context, NAME).use { new ->
            val after = LibraryStore(new)
            for (name in listOf("a", "b")) {
                after.run(listOf(Statement.of("INSERT INTO photos (id, scope, state, sha256, onServer) VALUES (?, 'server me', 'gone', ?, 0)") to listOf("from-file-$name", "sum-$name")))
            }
            fun states() = after.photos("server me").associate { it.id to it.state }
            // The removed one is still in the trash of the phone.
            look(after, "server me", item(2, "b.jpg", "sum-b"))
            assertEquals(mapOf("from-file-a" to "gone", "from-file-b" to "here"), states())
            assertTrue(after.hasLost("server me"))
            look(after, "server me", *files())
            assertEquals(mapOf("from-file-a" to "removed", "from-file-b" to "here"), states())
            assertFalse(after.hasLost("server me"))
        }
    }

    @Test
    fun theListFollowsPhotosToAnotherAccount() {
        look(store, "http://a me", item(1, "a.jpg"))
        look(store, "http://a other", item(2, "b.jpg"))
        look(store, "", item(3, "c.jpg"), item(4, "d.jpg"))
        for (name in listOf("a.jpg", "b.jpg", "c.jpg")) store.run(listOf(setState("removed", name)))
        // A server has said its key, and an account takes over the library of the phone.
        store.moveScope("http://a me", "key me")
        run("UPDATE photos SET scope = 'key me' WHERE scope = ''")
        assertEquals(
            mapOf("key me" to setOf(1L, 3L), "key other" to setOf(2L)),
            database.removed.now.mapValues { (_, files) -> files.map { it.spot.mediaId }.toSet() },
        )
        assertEquals(listOf(setOf(1L, 3L), setOf(2L), emptySet(), emptySet()), lostAfterABreak("key me", "key other", "", "http://a me"))
    }

    @Test
    fun withoutRemovedPhotosABrokenFileChangesNothingForTheBackup() {
        look(store, "server me", item(1, "a.jpg"))
        breakFile()
        LibraryDatabase(context, NAME).use { new ->
            val after = LibraryStore(new)
            assertFalse(after.hasLost("server me"))
            look(after, "server me", item(1, "a.jpg"))
            assertEquals(mapOf("a.jpg" to "here"), states(after, "server me"))
            assertEquals(emptySet<Spot>(), after.removed("server me"))
        }
    }

    @Test
    fun aNewIdReachesAllTables() {
        photo(ONE)
        photo("next", state = "old")
        run("UPDATE photos SET replacedBy = ? WHERE id = 'next'", ONE)
        run("INSERT INTO places (photo, volume, mediaId, version) VALUES (?, 'v', 1, '1')", ONE)
        run("INSERT INTO projects (id, scope, dataJson) VALUES ('p', '', ?)", "{\"order\":[\"$ONE\"]}")
        mark(ONE, "p", 3, null, null, 1)
        change("1", ONE, data = "{\"photos\":[\"$ONE\"]}")
        assertEquals(listOf(Renamed(ONE, TWO)), store.follow("", listOf(Said(ONE, TWO, "here", true))))
        assertNull(store.photo("", ONE))
        assertTrue(store.photo("", TWO)!!.onServer)
        for (sql in listOf("SELECT photo FROM places", "SELECT photo FROM inProjects", "SELECT photo FROM changes", "SELECT replacedBy FROM photos WHERE id = 'next'")) {
            assertEquals(sql, TWO, one(sql))
        }
        assertEquals("{\"photos\":[\"$TWO\"]}", one("SELECT dataJson FROM changes"))
        assertEquals("{\"order\":[\"$TWO\"]}", one("SELECT dataJson FROM projects"))
        // Nothing is left to say.
        assertNull(store.follow("", listOf(Said(TWO, TWO, "here", true))))
    }

    @Test
    fun twoRowsBecomeOneAndNoChangeIsLost() {
        photo(ONE)
        photo(TWO, state = "gone", onServer = 1)
        mark(ONE, "p", 5, null, "{\"a\":1}", 20)
        mark(TWO, "p", 2, "Red", null, 10)
        mark(ONE, "q", 1, null, null, 5)
        change("1", ONE)
        change("2", TWO)
        run("INSERT INTO places (photo, volume, mediaId) VALUES (?, 'v', 1)", ONE)
        run("INSERT INTO places (photo, volume, mediaId) VALUES (?, 'v', 2)", TWO)
        assertEquals(listOf(Renamed(ONE, TWO)), store.follow("", listOf(Said(ONE, TWO, "here", true))))
        assertEquals(1L, count("photos"))
        assertEquals("here", one("SELECT state FROM photos"))
        assertEquals("[{\"project\":\"p\",\"rating\":5,\"label\":\"Red\",\"editsJson\":\"{\\\"a\\\":1}\"},{\"project\":\"q\",\"rating\":1,\"label\":null,\"editsJson\":null}]", rows("SELECT project, rating, label, editsJson FROM inProjects ORDER BY project").toString())
        assertEquals(2L, one("SELECT count(*) FROM changes WHERE photo = ?", TWO))
        assertEquals(2L, one("SELECT count(*) FROM places WHERE photo = ?", TWO))
    }

    @Test
    fun ofTwoEditsTheLaterOnesCountAndTheOthersAreAVersion() {
        fun edits(value: Int) = "{\"quick_fix\":{\"exposure\":{\"exposure\":$value}}}"
        fun edited(id: String, photo: String) =
            run("INSERT INTO changes (id, scope, kind, project, photo, at) VALUES (?, '', 'phone-edits', 'p', ?, 1766600000000)", id, photo)
        fun versions() = rows("SELECT photo, dataJson FROM changes WHERE kind = 'version'")
        photo(ONE)
        photo(TWO)
        mark(ONE, "p", null, null, edits(1), 10)
        mark(TWO, "p", null, null, edits(2), 20)
        edited("1", ONE)
        edited("2", TWO)
        store.follow("", listOf(Said(ONE, TWO, "here", true)))
        assertEquals(edits(2), one("SELECT editsJson FROM inProjects"))
        val version = versions().getJSONObject(0)
        assertEquals(TWO, version.getString("photo"))
        JSONObject(version.getString("dataJson")).run {
            assertEquals("{\"exposure\":{\"exposure\":1}}", getJSONObject("adjustments").toString())
            assertTrue(getString("name").startsWith("${Build.MODEL}, 20"))
        }

        // The other way round, and with edits that are the same or already on the server.
        run("DELETE FROM changes")
        photo(ONE)
        mark(ONE, "p", null, null, edits(3), 30)
        edited("3", TWO)
        store.follow("", listOf(Said(ONE, TWO, "here", true)))
        assertEquals(edits(3), one("SELECT editsJson FROM inProjects"))
        assertEquals(1, versions().length())
        run("DELETE FROM changes")
        for ((value, waits) in listOf(3 to true, 4 to false)) {
            photo(ONE)
            mark(ONE, "p", null, null, edits(value), 40L + value)
            if (waits) edited("4", TWO)
            store.follow("", listOf(Said(ONE, TWO, "here", true)))
            assertEquals(0, versions().length())
            run("DELETE FROM changes")
        }
    }

    @Test
    fun editsThatWereResetOnTheOtherPhotoLaterAreAVersion() {
        val edits = "{\"quick_fix\":{\"exposure\":{\"exposure\":1}}}"
        // Never edited, and all edits taken back.
        for ((later, left, versions) in listOf(Triple(null, edits, 0L), Triple("{}", "{}", 1L))) {
            for (table in listOf("photos", "inProjects", "changes")) run("DELETE FROM $table")
            photo(ONE)
            photo(TWO)
            mark(ONE, "p", null, null, edits, 10)
            mark(TWO, "p", 3, null, later, 20)
            run("INSERT INTO changes (id, scope, kind, project, photo, at) VALUES ('1', '', 'phone-edits', 'p', ?, 1766600000000)", ONE)
            store.follow("", listOf(Said(ONE, TWO, "here", true)))
            assertEquals(left, one("SELECT editsJson FROM inProjects"))
            assertEquals(versions, one("SELECT count(*) FROM changes WHERE kind = 'version'"))
        }
    }

    @Test
    fun anotherAccountKeepsItsRows() {
        photo(ONE)
        photo(TWO, scope = "key other")
        change("1", TWO, scope = "key other")
        assertTrue(store.follow("", listOf(Said(ONE, TWO, "here", true))).orEmpty().isEmpty())
        assertTrue(store.photo("", ONE)!!.onServer)
        assertEquals("key other", one("SELECT scope FROM photos WHERE id = ?", TWO))
        assertNull(store.photo("", TWO))
        assertTrue(store.placesOf("", TWO).isEmpty())
        assertEquals(listOf(1, 0), store.counts("").run { listOf(photos, waiting) })
        // But its files may not leave the phone either.
        assertEquals(setOf(TWO), store.waiting().photos)
    }

    @Test
    fun theSameContentIsOnePhoto() {
        photo("new", added = 9)
        photo("sent", sha256 = "s", onServer = 1)
        photo("else", scope = "other", sha256 = "s")
        change("1", "new")
        assertEquals(listOf(Renamed("new", "sent")), store.keepChecksum("", "new", "s"))
        assertEquals("sent", one("SELECT photo FROM changes"))
        assertEquals(2L, count("photos"))
        assertTrue(store.keepChecksum("", "sent", "s").isEmpty())
    }

    @Test
    fun aServerThatNowSaysItsKeyKeepsItsLibrary() {
        photo("a", scope = "https://x me")
        photo("b", scope = "https://x you")
        change("1", "a", scope = "https://x me")
        store.keepFact("https://x me", "n", "v")
        photo("c", scope = "https://x:8080 me")
        store.moveScope("https://x me", "key me")
        assertEquals(listOf(1, 1), store.counts("key me").run { listOf(photos, waiting) })
        assertEquals("v", store.fact("key me", "n"))
        // Otherwise it would be offered to the first account, as one of another server.
        assertEquals(1, store.counts("key you").photos)
        assertEquals(0, store.counts("https://x you").photos)
        assertEquals(1, store.counts("https://x:8080 me").photos)
        // A row that is there already stays as it is.
        store.keepFact("https://x me", "n", "old")
        store.moveScope("https://x me", "key me")
        assertEquals("v", store.fact("key me", "n"))
    }

    @Test
    fun aLibraryLeftToThePhoneFindsItsServerWithTheKey() {
        photo("a")
        store.keepFact("", "owner", "https://x me")
        store.moveScope("https://x:8080 me", "other me")
        assertEquals("https://x me", store.fact("", "owner"))
        store.moveScope("https://x me", "key me")
        assertEquals("key me", store.fact("", "owner"))
    }

    @Test
    fun marksHaveTheTimeOfTheOldestThatWaits() {
        photo(ONE)
        mark(ONE, "p", 4, "Red", "{\"exposure\":1}", 90)
        fun note(id: String, project: String, data: String?, at: Int) = run(
            "INSERT INTO changes (id, scope, kind, project, photo, dataJson, at) VALUES (?, '', 'phone-marks', ?, ?, ?, ?)", id, project, ONE, data, at,
        )
        assertNull(store.marks(ONE, "p")!!.markedAt)
        note("1", "p", null, 50)
        note("2", "q", null, 10)
        assertEquals(50L, store.marks(ONE, "p")!!.markedAt)
        note("3", "p", "{\"times\":{\"rating\":40,\"label\":30},\"base\":{\"rating\":1}}", 60)
        assertEquals(30L, store.marks(ONE, "p")!!.markedAt)
        note("4", "p", "broken", 70)
        assertEquals(30L, store.marks(ONE, "p")!!.markedAt)
    }

    private class Sent(override val name: String, override val key: String = name, override val version: String = "1") : SourceFile {
        override val type = "image/jpeg"
        override val folder: String? = null
        override val origin = FileOrigin.GALLERY
        override val size = 1L
        override fun open() = ByteArray(1).inputStream()
    }

    @Test
    fun anUploadReadsAndWritesTheRows() {
        photo(ONE, sha256 = "s")
        mark(ONE, "p", 4, "Blue", "{\"exposure\":1}", 1_766_600_000_000)
        val library: PhoneLibrary = BackupLibrary(store, "")
        val wish = library.wish(Sent("a.jpg"), "s", "p")!!
        assertEquals(listOf(ONE, 4, "Blue", null, true), listOf(wish.assetId, wish.marks?.rating, wish.marks?.colorLabel, wish.marks?.flag, wish.editsFollow))
        assertNull(library.wish(Sent("a.jpg"), "s", "q")!!.marks)
        assertNull(library.wish(Sent("b.jpg"), "t", "p"))
        assertEquals(mapOf(ONE to "s"), library.checksums(all = false))
        library.follow(Sent("a.jpg"), "s", KnownFile("present", TWO))
        assertTrue(store.photo("", TWO)!!.onServer)
        assertTrue(library.checksums(all = false).isEmpty())
        library.follow(mapOf(TWO to KnownFile("trashed", TWO)))
        assertEquals(PhotoRow.TRASHED to false, store.photo("", TWO)!!.run { state to onServer })
        library.follow(mapOf(TWO to KnownFile("deleted", null)))
        assertEquals(PhotoRow.DELETED, store.photo("", TWO)!!.state)
    }

    /** The backup can be done with a file before the gallery is read and the photo has a row. */
    @Test
    fun aRowThatIsLaterThanTheBackupFindsThePhotoOfTheServer() {
        fun file(id: Int, version: String = "1") = Sent("$id.jpg", "content://media/external_primary/images/media/$id", version)
        BackupDatabase(context, "library-test-log.db").use { backup ->
            val log = BackupLog(backup, "account")
            val library = Library(context, store)
            fun done(file: SourceFile, sha256: String) {
                log.keepChecksum(file, Checksum(sha256, 1))
                log.finish(file, "p")
            }
            done(file(1), "s1")
            log.keepChecksum(file(2), Checksum("s2", 1))
            done(file(3), "s3")
            // Its number is not one of the gallery.
            done(Sent("picked", "picked:4"), "s4")
            // From before Android gave the numbers anew.
            done(Sent("5.mp4", "content://media/external_primary/video/media/1", "old"), "s5")
            done(file(6), "s6")

            fun late(id: String, number: Long) {
                photo(id)
                place(id, number)
            }
            late(ONE, 1)
            mark(ONE, "p", 4, null, "{\"exposure\":1}", 5)
            change("c", ONE)
            late("sending", 2)
            late("changed", 3)
            run("UPDATE places SET version = '2' WHERE photo = 'changed'")
            late("new", 4)
            late("binned", 6)

            // Without an answer, nothing is written that the backup could take for a lost file.
            assertThrows(IOException::class.java) { library.settle("", log) { throw IOException() } }
            assertNull(store.photo("", ONE)!!.sha256)

            val asked = mutableListOf<String>()
            fun settle() = library.settle("", log) { checksums ->
                asked += checksums
                mapOf("s1" to KnownFile("present", TWO), "s2" to KnownFile("new", null), "s6" to KnownFile("trashed", "t")).filterKeys(checksums::contains)
            }
            settle()
            assertEquals(listOf("s1", "s2", "s6"), asked.sorted())
            assertNull(store.photo("", ONE))
            assertEquals(true to "s1", store.photo("", TWO)!!.run { onServer to sha256 })
            assertEquals(4, store.marks(TWO, "p")!!.rating)
            assertEquals(TWO, one("SELECT photo FROM changes"))
            // It is still being sent, and the answer may be older than the end of that.
            assertEquals(false to null, store.photo("", "sending")!!.run { onServer to sha256 })
            assertEquals(PhotoRow.TRASHED, store.photo("", "t")!!.state)
            assertEquals(listOf(null, null), listOf("changed", "new").map { store.photo("", it)!!.sha256 })
            // Nobody asks again about what is settled.
            asked.clear()
            settle()
            assertEquals(listOf("s2"), asked)
        }
    }

    @Test
    fun aRowThatIsWrittenDuringAnUploadGetsItsChecksum() {
        val uri = Uri.parse("content://media/external_primary/images/media/1")
        val spot = Spot("external_primary", 1)
        val file = PhonePhoto(context, uri, "$ONE.jpg", "image/jpeg", "DCIM/Camera/", 5, 1, 1, true, 1, "7", "Camera", spot, 4, 3)
        val library: PhoneLibrary = BackupLibrary(store, "")
        library.keepChecksum(file, "s")
        // The gallery is only read now.
        photo(ONE)
        place(ONE, 1)
        run("UPDATE places SET version = ?", file.version)
        library.follow(file, "s", KnownFile("present", TWO))
        assertEquals(true to "s", store.photo("", TWO)!!.run { onServer to sha256 })

        // An older version of the app left it out.
        run("UPDATE photos SET sha256 = NULL")
        BackupDatabase(context, "library-test-log.db").use { backup ->
            val log = BackupLog(backup, "account")
            log.keepChecksum(file, Checksum("s", 5))
            log.finish(file, TWO)
            val asked = mutableListOf<String>()
            repeat(2) {
                Library(context, store).settle("", log) { some -> some.associateWith { KnownFile("present", TWO) }.also { asked += some } }
            }
            assertEquals(listOf("s"), asked)
        }
        assertEquals(true to "s", store.photo("", TWO)!!.run { onServer to sha256 })
    }

    @Test
    fun writesAGalleryOf50000PhotosAtOnce() {
        val items = (1L..50_000L).map {
            GalleryItem("$it", Spot("external_primary", it), "DCIM/Camera", "$it.jpg", "image/jpeg", it, "$it-1", it, it, 4, 3, "7", null, "r")
        }
        val view = GalleryView(complete = true, stable = true, setOf("external_primary"))
        fun refresh(items: List<GalleryItem>): Long {
            val start = System.currentTimeMillis()
            store.update("") { GalleryCompare(items, it.photos, it.places, view, emptyMap(), it.others, LibraryStore::newId).plan() }
            return System.currentTimeMillis() - start
        }
        val first = refresh(items)
        val nothingNew = refresh(items)
        val halfGone = refresh(items.drop(25_000))
        assertEquals(listOf(25_000L, 25_000L), listOf("here", "gone").map { one("SELECT count(*) FROM photos WHERE state = ?", it) })
        println("50,000 photos: $first ms, $nothingNew ms, $halfGone ms")
        assertTrue("$first, $nothingNew, $halfGone ms", first < 60_000 && nothingNew < 20_000 && halfGone < 40_000)
    }

    private fun place(photo: String, id: Long) = run(
        "INSERT INTO places (photo, volume, mediaId, name, version) VALUES (?, ?, ?, ?, ?)", photo, "external_primary", id, "$photo.jpg", "1",
    )

    @Test
    fun aDateInAFileIsReadOnceAndCountsForThisVersionOfIt() {
        val items = listOf(1L, 2L).map {
            GalleryItem("$it", Spot("external_primary", it), "DCIM/Camera", "$it.jpg", "image/jpeg", it, "$it-1", 9, 9, 4, 3, "7", null, "r", isDated = false)
        }
        val view = GalleryView(complete = true, stable = true, setOf("external_primary"))
        store.update("") { GalleryCompare(items, it.photos, it.places, view, emptyMap(), it.others, LibraryStore::newId).plan() }
        val (one, two) = store.undated("").sortedBy { it.spot.mediaId }
        assertFalse("the file has changed", store.keepDates("", mapOf(one.copy(version = "other") to 5L)))
        assertEquals(2, store.undated("").size)
        assertTrue(store.keepDates("", mapOf(one to 5L, two to null)))
        assertEquals(listOf(5L, 9L), listOf(one, two).map { store.photo("", it.photo)!!.taken })
        assertEquals(emptyList<PlaceRow>(), store.undated(""))
        // Both files are as they were, so nothing is new.
        val again = store.update("") { GalleryCompare(items, it.photos, it.places, view, emptyMap(), it.others, LibraryStore::newId).plan() }
        assertTrue(again.first.isEmpty)
    }

    /** Android throws nearly anything for a broken file, and this must not end the app at each start. */
    @Test
    fun aFileThatCannotBeReadDoesNotKeepOthersFromTheirDate() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU)
        for (permission in PhoneMedia.permissions()) {
            InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(context.packageName, permission)
        }
        val run = "dates-${System.currentTimeMillis()}"
        val pictures = mutableListOf<Uri>()
        try {
            for (name in listOf("good", "broken", "refused", "last")) pictures += picture("$run-$name.jpg", ByteArray(1_000) { 1 })
            val files = PhoneMedia(context).read(pictures.map { it.lastPathSegment!!.toLong() })!!
            assertEquals(4, files.size)
            // The first are the newest.
            val items = files.map {
                val added = 10L - pictures.indexOfFirst { picture -> picture.lastPathSegment == "${it.spot.mediaId}" }
                GalleryItem(it.key, it.spot, "DCIM/Camera", it.name, it.type, it.size, it.version, 9, added, 4, 3, "7", null, "r", isDated = false)
            }
            val view = GalleryView(complete = true, stable = true, setOf("external_primary"))
            store.update("") { GalleryCompare(items, it.photos, it.places, view, emptyMap(), it.others, LibraryStore::newId).plan() }

            val read = mutableListOf<String>()
            var isRefused = true
            fun dateOf(file: PhonePhoto): Long? {
                val name = file.name.removePrefix("$run-").removeSuffix(".jpg").also(read::add)
                if (name == "broken") throw IllegalArgumentException("setDataSource failed")
                if (name == "refused" && isRefused) throw SecurityException("not this one")
                return 5
            }
            fun dates() = rows("SELECT name, taken FROM photos").let { all ->
                (0 until all.length()).map(all::getJSONObject).associate { it.getString("name").removePrefix("$run-").removeSuffix(".jpg") to it.getLong("taken") }
            }
            val library = Library(context, store)
            library.readDates("", ::dateOf)
            assertEquals(listOf("good", "broken", "refused", "last"), read)
            assertEquals(mapOf("good" to 5L, "broken" to 9L, "refused" to 9L, "last" to 5L), dates())
            // The broken one is done with. The other one can be allowed by now.
            read.clear()
            isRefused = false
            library.readDates("", ::dateOf)
            assertEquals(listOf("refused"), read)
            assertEquals(5L, dates()["refused"])
            read.clear()
            library.readDates("", ::dateOf)
            assertEquals(emptyList<String>(), read)
        } finally {
            pictures.forEach { context.contentResolver.delete(it, null, null) }
        }
    }

    @Test
    fun aComparisonIsNotWrittenOverAStar() {
        val items = listOf(GalleryItem("1", Spot("external_primary", 1), "DCIM/Camera", "1.jpg", "image/jpeg", 1, "1", 1, 1, 4, 3, "7", null, "r"))
        val view = GalleryView(complete = true, stable = true, setOf("external_primary"))
        fun plan(rows: LibraryStore.Rows) =
            GalleryCompare(items, rows.photos, rows.places, view, emptyMap(), rows.others, LibraryStore::newId).plan()
        val before = store.rows("")
        photo("a")
        assertNull(store.write("", before, plan(before)))
        assertEquals(1L, count("photos"))
        val now = store.rows("")
        assertEquals(emptyList<Renamed>(), store.write("", now, plan(now)))
        assertEquals(2L, count("photos"))
    }

    @Test
    fun knowsTheFilesOfPhotosThatTheUserHasRemoved() {
        photo("removed", state = PhotoRow.REMOVED)
        photo("here")
        photo("foreign", scope = "server me", state = PhotoRow.REMOVED)
        for ((number, id) in listOf("removed", "removed", "here", "foreign").withIndex()) place(id, number + 1L)
        assertEquals(setOf(1L, 2L), store.removed("").map { it.mediaId }.toSet())
        // Now they are in the trash of the phone. Only the one that was not removed can come back by itself.
        store.markGone("", listOf("removed", "here", "foreign", "unknown"))
        assertEquals(setOf(1L, 2L), store.removed("").map { it.mediaId }.toSet())
        assertEquals("removed gone removed", listOf("removed", "here", "foreign").joinToString(" ") { one("SELECT state FROM photos WHERE id = '$it'").toString() })
    }

    @Test
    fun knowsWhichPhotosTheUserHasTakenOutOfProjects() {
        val project = "aaaaaaaa-0000-4000-8000-000000000001"
        photo("out")
        photo("old", state = PhotoRow.OLD)
        run("UPDATE photos SET replacedBy = 'new' WHERE id = 'old'")
        photo("new")
        photo("here")
        photo("foreign", scope = "server me")
        for ((number, id) in listOf("out", "new", "here", "foreign").withIndex()) place(id, number + 1L)
        for (id in listOf("out", "old")) store.keepFact("", "left/$project/$id", "{}")
        store.keepFact("server me", "left/$project/here", "{}")
        assertEquals(mapOf(1L to setOf(project), 2L to setOf(project)), store.leftOut("").mapKeys { it.key.mediaId })
        // Another ID from the server, or a second file with the same content.
        store.follow("", listOf(Said("out", "other", PhotoRow.HERE, true, null)))
        assertEquals("{}", store.fact("", "left/$project/other"))
        assertNull(store.fact("", "left/$project/out"))
    }

    @Test
    fun rowsAboutSomeFilesAreAllThatTheseCanChange() {
        for ((number, id) in listOf("there", "other", "content").withIndex()) {
            photo(id, sha256 = "sum-$id")
            place(id, number + 1L)
        }
        // A copy of the first one, in another album.
        place("there", 9)
        photo("gone", state = "gone")
        place("gone", 4)
        photo("nowhere")
        photo("old", state = "old")
        photo("foreign", scope = "server me")
        place("foreign", 5)
        val rows = store.rowsAbout("", setOf(1L, 5L), setOf("sum-content"))
        assertEquals(setOf("there", "content", "gone", "nowhere"), rows.photos.map { it.id }.toSet())
        assertEquals(setOf(1L, 3L, 4L, 9L), rows.places.map { it.spot.mediaId }.toSet())
        assertEquals(setOf("foreign"), rows.others)
        assertEquals(1, store.countWithoutPlace(""))
        assertEquals(setOf(1L, 2L, 3L, 9L), store.mediaIds("", setOf("external_primary")).toSet())
        assertTrue(store.mediaIds("", setOf("1a2b-3c4d")).isEmpty())
    }

    private fun picture(name: String, bytes: ByteArray, folder: String = "DCIM/Camera/"): Uri {
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg")
            put(MediaStore.MediaColumns.RELATIVE_PATH, folder)
        }
        return context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)!!.also { fill(it, bytes) }
    }

    /** Android reads the size of the file some time after it was written. */
    private fun fill(picture: Uri, bytes: ByteArray) {
        context.contentResolver.openOutputStream(picture, "wt")!!.use { it.write(bytes) }
        val end = System.currentTimeMillis() + 10_000
        fun size() = context.contentResolver.query(picture, arrayOf(MediaStore.MediaColumns.SIZE), null, null, null)!!
            .use { if (it.moveToFirst()) it.getLong(0) else -1 }
        while (size() != bytes.size.toLong() && System.currentTimeMillis() < end) Thread.sleep(50)
        assertEquals(bytes.size.toLong(), size())
    }

    /** After the first time, only what is new or was changed is read. */
    @Test
    fun followsTheGalleryWithoutReadingAllOfIt() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU)
        val settings = BackupSettings(context)
        val rules = settings.rulesFor(RuleOwners.PHONE)
        settings.save(RuleOwners.PHONE, emptyList())
        for (permission in PhoneMedia.permissions()) {
            InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(context.packageName, permission)
        }
        val library = Library(context, store)
        val run = "library-${System.currentTimeMillis()}"
        val pictures = mutableListOf<Uri>()
        fun refresh(): Library.Refreshed {
            // Android may still look at what other tests have left.
            repeat(20) {
                if (!GalleryState.of(context).scanning) return library.refresh("", null)
                Thread.sleep(250)
            }
            return library.refresh("", null)
        }
        fun counts(done: Library.Refreshed) = listOf(done.added, done.gone, done.back, done.replaced)
        try {
            pictures += picture("$run-1.jpg", ByteArray(1_000) { 1 })
            assertTrue(refresh().whole)
            refresh().let { assertEquals(listOf(0, 0, 0, 0) to false, counts(it) to it.whole) }
            pictures += picture("$run-2.jpg", ByteArray(2_000) { 2 })
            refresh().let { assertEquals(listOf(1, 0, 0, 0) to false, counts(it) to it.whole) }
            // Its content is another one now.
            fill(pictures[1], ByteArray(3_000) { 3 })
            refresh().let { assertEquals(listOf(0, 0, 0, 1) to false, counts(it) to it.whole) }
            context.contentResolver.delete(pictures.removeAt(0), null, null)
            refresh().let { assertEquals(listOf(0, 1, 0, 0) to false, counts(it) to it.whole) }
            // A row that nobody has compared yet can be any file.
            photo("restored")
            assertTrue(refresh().whole)
            assertFalse(refresh().whole)
            // A photo of an album without a rule, which every look so far has left out.
            pictures += picture("$run-3.jpg", ByteArray(4_000) { 4 }, "Pictures/$run/")
            refresh().let { assertEquals(listOf(0, 0, 0, 0) to false, counts(it) to it.whole) }
            val shared = Spot(MediaStore.VOLUME_EXTERNAL_PRIMARY, ContentUris.parseId(pictures.last()))
            assertNull(store.photoAt("", shared))
            library.look("", null, setOf(shared)).let { assertEquals(listOf(1, 0, 0, 0) to false, counts(it) to it.whole) }
            val row = store.photoAt("", shared)
            assertNotNull(row)
            // The next one neither takes it away nor finds it again.
            library.look("", null, setOf(shared)).let { assertEquals(listOf(0, 0, 0, 0) to false, counts(it) to it.whole) }
            refresh().let { assertEquals(listOf(0, 0, 0, 0) to false, counts(it) to it.whole) }
            assertEquals(row, store.photoAt("", shared))
        } finally {
            pictures.forEach { context.contentResolver.delete(it, null, null) }
            settings.save(RuleOwners.PHONE, rules)
        }
    }

    private companion object {
        const val NAME = "library-test.db"
        const val OLDER = "library-test-older.db"
        const val KILLED = "library-test-killed.db"
        const val ONE = "0b6f7f0e-8a51-4c1d-9d3e-2f1c7a9b0001"
        const val TWO = "0b6f7f0e-8a51-4c1d-9d3e-2f1c7a9b0002"
    }
}
