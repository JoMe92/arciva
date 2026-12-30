package io.github.jome92.arciva.library

import android.content.ContentValues
import android.database.Cursor
import android.database.sqlite.SQLiteCursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteDiskIOException
import android.database.sqlite.SQLiteException
import android.database.sqlite.SQLiteProgram
import android.os.Build
import android.util.Log
import io.github.jome92.arciva.forLog
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Photos with waiting changes: their IDs, places and checksums. */
class WaitingChanges(val photos: Set<String>, val spots: Set<Spot>, val checksums: Set<String>)

/** The ID of a photo is another one now, in all tables. */
data class Renamed(val from: String, val to: String)

/** What the server has of the photo `id`. `state` is the one that its row gets. */
class Said(val id: String, val assetId: String?, val state: String, val onServer: Boolean, /** For a row that has none yet. */ val sha256: String? = null)

/**
 * The rows of the library. `scope` says whose they are: empty without a server, otherwise the
 * key of the server and the account. It knows nothing of the gallery and of the network.
 */
class LibraryStore(private val database: LibraryDatabase) {
    private val reading get() = database.readableDatabase
    private val writing get() = database.writableDatabase

    // What the interface asks for.

    /** All steps, or none. The answer has the rows and the number of changed rows of each step. */
    fun run(steps: List<Pair<Statement, List<Any?>>>): JSONArray {
        val results = JSONArray()
        val work = { db: SQLiteDatabase ->
            for ((statement, values) in steps) {
                val rows = if (statement.isQuestion) ask(db, statement.sql, values) else JSONArray()
                val changed = if (statement.isQuestion) 0 else change(db, statement.sql, values)
                results.put(JSONObject().put("rows", rows).put("changed", changed))
            }
        }
        // One question alone need not wait for somebody who writes.
        if (steps.size == 1 && steps[0].first.isQuestion) work(reading) else writing.run { if (steps.any { (step) -> changesPhotos(step.sql) }) changePhotos { work(this) } else inTransaction { work(this) } }
        return results
    }

    /**
     * What the user has removed is also written down beside the database, before it counts here.
     * So a break at any moment leaves too many files in that list, and never too few.
     */
    private inline fun <T> SQLiteDatabase.changePhotos(action: () -> T): T {
        var isOther = false
        val result = inTransaction {
            // The list has all that the rows say, so nobody has to ask for these.
            val before = database.removed.now
            val result = action()
            val after = removedFiles()
            isOther = before != after
            try {
                database.removed.keep((before.keys + after.keys).associateWith { before[it].orEmpty() + after[it].orEmpty() })
            } catch (error: IOException) {
                throw SQLiteDiskIOException(error.message)
            }
            result
        }
        if (isOther) removedAsNow()
        return result
    }

    /** Without those that the user has brought back. */
    private fun SQLiteDatabase.removedAsNow() = try {
        // Nobody changes the rows meanwhile.
        inTransaction { database.removed.keep(removedFiles()) }
    } catch (error: IOException) {
        Log.w("Arciva", "The list of removed photos is longer than it has to be", error.forLog())
    } catch (error: SQLiteException) {
        Log.w("Arciva", "The list of removed photos is longer than it has to be", error.forLog())
    }

    private fun SQLiteDatabase.removedFiles(): Map<String, Set<RemovedFile>> = all(
        "SELECT scope, volume, mediaId, places.name, version FROM photos JOIN places ON places.photo = photos.id WHERE state = 'removed'",
    ) { it.getString(0) to RemovedFile(Spot(it.getString(1), it.getLong(2)), it.getString(3), it.getString(4)) }
        .groupBy({ it.first }, { it.second }).mapValues { it.value.toSet() }

    private fun ask(db: SQLiteDatabase, sql: String, values: List<Any?>): JSONArray {
        // `rawQuery` would turn all values into texts, and `1 = '1'` is false.
        val cursor = db.rawQueryWithFactory({ _, driver, table, query ->
            bind(query, values)
            SQLiteCursor(driver, table, query)
        }, sql, null, "")
        return cursor.use { row ->
            val rows = JSONArray()
            while (row.moveToNext()) {
                val one = JSONObject()
                for (column in 0 until row.columnCount) one.put(row.getColumnName(column), valueOf(row, column))
                rows.put(one)
            }
            rows
        }
    }

    private fun valueOf(row: Cursor, column: Int): Any = when (row.getType(column)) {
        Cursor.FIELD_TYPE_NULL -> JSONObject.NULL
        Cursor.FIELD_TYPE_INTEGER -> row.getLong(column)
        Cursor.FIELD_TYPE_FLOAT -> row.getDouble(column).let { if (it.isFinite()) it else JSONObject.NULL }
        Cursor.FIELD_TYPE_BLOB -> throw Refused("Bytes cannot be read, only texts and numbers.")
        else -> row.getString(column)
    }

    private fun change(db: SQLiteDatabase, sql: String, values: List<Any?>): Int =
        db.compileStatement(sql).use { statement ->
            bind(statement, values)
            statement.executeUpdateDelete()
        }

    private fun bind(program: SQLiteProgram, values: List<Any?>) = values.forEachIndexed { index, value ->
        when (value) {
            null, JSONObject.NULL -> program.bindNull(index + 1)
            is Boolean -> program.bindLong(index + 1, if (value) 1 else 0)
            is Int -> program.bindLong(index + 1, value.toLong())
            is Long -> program.bindLong(index + 1, value)
            is Number -> program.bindDouble(index + 1, value.toDouble())
            is String -> program.bindString(index + 1, value)
            else -> throw Refused("Only texts, numbers, true, false and null can be values.")
        }
    }

    class Counts(val photos: Int, val waiting: Int, val gone: Int)

    fun counts(scope: String) = Counts(
        count("SELECT count(*) FROM photos WHERE scope = ? AND state = '${PhotoRow.HERE}'", scope),
        count("SELECT count(*) FROM changes WHERE scope = ?", scope),
        // Whoever frees up space knows that these are gone.
        count("SELECT count(*) FROM photos WHERE scope = ? AND state = '${PhotoRow.GONE}' AND onServer = 0", scope),
    )

    fun hasPhotos(scope: String) = count("SELECT EXISTS (SELECT 1 FROM photos WHERE scope = ?)", scope) > 0

    fun hasChanges(scope: String) = count("SELECT EXISTS (SELECT 1 FROM changes WHERE scope = ?)", scope) > 0

    private fun count(sql: String, vararg values: String): Int =
        reading.rawQuery(sql, values).use { if (it.moveToFirst()) it.getInt(0) else 0 }

    fun fact(scope: String, name: String): String? =
        first("SELECT value FROM facts WHERE scope = ? AND name = ?", scope, name) { it.getString(0) }

    fun keepFact(scope: String, name: String, value: String) {
        writing.execSQL("INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, ?, ?)", arrayOf(scope, name, value))
    }

    /**
     * The server can say its key only since its last update. Its library is still the same. The
     * libraries of its other accounts move as well: under the address, they would look like those
     * of another server, and be offered to whoever is logged in.
     */
    fun moveScope(from: String, to: String) {
        // Behind the server, a scope has the ID of the account, which has no space.
        val old = from.substringBeforeLast(' ') + " "
        val new = to.substringBeforeLast(' ') + " "
        val length = old.length.toString()
        database.removed.moveScopes(old, new)
        val tables = listOf("photos", "projects", "changes", "facts")
        // An account may have left its library to the phone. The interface looks for this at its next login.
        if (fact("", OWNER)?.startsWith(old) == true) keepFact("", OWNER, new + fact("", OWNER)!!.substring(old.length))
        if (tables.none { count("SELECT EXISTS (SELECT 1 FROM $it WHERE substr(scope, 1, CAST(? AS INTEGER)) = ?)", length, old) > 0 }) return
        writing.run {
            changePhotos {
                for (table in tables) {
                    execSQL(
                        "UPDATE OR IGNORE $table SET scope = ? || substr(scope, ?) WHERE substr(scope, 1, ?) = ?",
                        arrayOf<Any>(new, old.length + 1, old.length, old),
                    )
                }
            }
        }
    }

    // What the gallery says.

    fun photos(scope: String): List<PhotoRow> = all("SELECT $COLUMNS FROM photos WHERE scope = ?", scope, make = ::photoOf)

    fun places(scope: String): List<PlaceRow> =
        all("SELECT $PLACE FROM places JOIN photos ON photos.id = places.photo WHERE photos.scope = ?", scope, make = ::placeOf)

    fun placesOf(scope: String, photo: String): List<PlaceRow> = all(
        "SELECT $PLACE FROM places JOIN photos ON photos.id = places.photo WHERE photos.scope = ? AND photos.id = ?",
        scope, photo, make = ::placeOf,
    )

    /** Files of photos that the user has removed from Arciva, also those that only a broken database had. */
    fun removed(scope: String): Set<Spot> = removedHere(scope) + database.removed.lost(scope).map(RemovedFile::spot).filter { spot ->
        first(
            "SELECT 1 FROM places l JOIN photos p ON p.id = l.photo WHERE p.scope = ? AND l.volume = ? AND l.mediaId = ?", scope, spot.volume, "${spot.mediaId}",
        ) { true } == null
    }

    /** Whether a broken database had removed photos that nobody has found in the gallery since then. */
    fun hasLost(scope: String) = database.removed.lost(scope).isNotEmpty()

    private fun removedHere(scope: String): Set<Spot> = removedPlaces(scope).map { it.second }.toSet()

    /** The photos that the user has removed from Arciva, with each of their files. */
    fun removedPlaces(scope: String): List<Pair<String, Spot>> = all(
        "SELECT photo, volume, mediaId FROM places JOIN photos ON photos.id = places.photo WHERE scope = ? AND state = '${PhotoRow.REMOVED}'", scope,
    ) { it.getString(0) to Spot(it.getString(1), it.getLong(2)) }

    /**
     * Files of photos that the user has taken out of projects without a server, with these projects.
     * Also of photos that such a file has become since then. The interface writes the facts as
     * `left/<project>/<photo>`, see `leftOut.ts`.
     */
    fun leftOut(scope: String): Map<Spot, Set<String>> = all(
        "WITH out AS (SELECT substr(name, 6, 36) AS project, substr(name, 43) AS photo FROM facts WHERE scope = ? AND name > 'left/' AND name < 'left0')," +
            " both AS (SELECT * FROM out UNION SELECT out.project, photos.replacedBy FROM out JOIN photos ON photos.id = out.photo WHERE replacedBy IS NOT NULL)" +
            " SELECT volume, mediaId, project FROM both JOIN places ON places.photo = both.photo",
        scope,
    ) { Spot(it.getString(0), it.getLong(1)) to it.getString(2) }.groupBy({ it.first }, { it.second }).mapValues { it.value.toSet() }

    /** Their files have just gone into the trash of the phone. If one comes back, so does its photo, unless it was removed. */
    fun markGone(scope: String, ids: Collection<String>) = writing.run {
        changePhotos { ids.forEach { id -> photo(scope, id)?.takeIf { it.state != PhotoRow.REMOVED }?.let { save(it.copy(state = PhotoRow.GONE)) } } }
    }

    fun photoAt(scope: String, spot: Spot): String? = first(
        "SELECT p.id FROM places l JOIN photos p ON p.id = l.photo WHERE p.scope = ? AND l.volume = ? AND l.mediaId = ? AND p.state = 'here'",
        scope, spot.volume, "${spot.mediaId}",
    ) { it.getString(0) }

    fun otherIds(scope: String): Set<String> =
        all("SELECT id FROM photos WHERE scope <> ?", scope) { it.getString(0) }.toHashSet()

    /** The rows that a comparison needs, and when they were read. */
    class Rows(val photos: List<PhotoRow>, val places: List<PlaceRow>, val others: Set<String>, val moment: Long?)

    fun rows(scope: String): Rows {
        val moment = Writers.now()
        return Rows(photos(scope), places(scope), otherIds(scope), moment)
    }

    /**
     * Only the rows that files at these places, or with this content, can say something about.
     * These are also all whose file is gone, as it may be back.
     */
    fun rowsAbout(scope: String, mediaIds: Set<Long>, checksums: Set<String>): Rows {
        val moment = Writers.now()
        val ids = LinkedHashSet<String>()
        fun find(sql: String, values: List<String>) = all(sql, *values.toTypedArray()) { ids += it.getString(0) }
        fun <T> each(values: Collection<T>, sql: String) = values.chunked(IDS_AT_ONCE).forEach { some ->
            find("$sql (${some.joinToString { "?" }})", listOf(scope) + some.map { "$it" })
        }
        each(mediaIds, "SELECT photos.id FROM places JOIN photos ON photos.id = places.photo WHERE scope = ? AND mediaId IN")
        each(checksums, "SELECT id FROM photos WHERE scope = ? AND sha256 IN")
        find("SELECT id FROM photos WHERE scope = ? AND state = '${PhotoRow.GONE}'", listOf(scope))
        find("SELECT id FROM photos WHERE scope = ? AND $WITHOUT_PLACE", listOf(scope))
        val photos = ids.chunked(IDS_AT_ONCE).flatMap { some ->
            all("SELECT $COLUMNS FROM photos WHERE id IN (${some.joinToString { "?" }})", *some.toTypedArray(), make = ::photoOf)
        }
        val places = ids.chunked(IDS_AT_ONCE).flatMap { some ->
            all("SELECT $PLACE FROM places WHERE photo IN (${some.joinToString { "?" }})", *some.toTypedArray(), make = ::placeOf)
        }
        return Rows(photos, places, otherIds(scope), moment)
    }

    /** Where the gallery has the photos that are here, on these drives. */
    fun mediaIds(scope: String, volumes: Set<String>): List<Long> = all(
        "SELECT mediaId FROM places JOIN photos ON photos.id = places.photo WHERE scope = ? AND state = '${PhotoRow.HERE}'" +
            " AND volume IN (${volumes.joinToString { "?" }})",
        scope, *volumes.toTypedArray(),
    ) { it.getLong(0) }

    /** How large the files at these places were. */
    fun sizesAt(scope: String, mediaIds: Collection<Long>): Set<Long> = mediaIds.chunked(IDS_AT_ONCE).flatMapTo(HashSet()) { some ->
        all(
            "SELECT places.size FROM places JOIN photos ON photos.id = places.photo WHERE scope = ? AND mediaId IN (${some.joinToString()})", scope,
        ) { it.getLong(0) }
    }

    /** Photos that were never found in this gallery. */
    fun countWithoutPlace(scope: String) = count("SELECT count(*) FROM photos WHERE scope = ? AND $WITHOUT_PLACE", scope)

    /**
     * Writes what a comparison of these rows has found. Returns the IDs that have changed with it,
     * or null if the interface or an upload has written since they were read: then nothing is
     * written. The comparison itself takes seconds, and nobody should wait for it with a star.
     */
    fun write(scope: String, rows: Rows, plan: GalleryPlan): List<Renamed>? {
        if (plan.isEmpty) return emptyList()
        return writing.run {
            changePhotos {
                if (!Writers.nobodySince(rows.moment)) return@changePhotos null
                write(scope, withRemoved(scope, plan))
                mergeSameContent(scope)
            }
        }.also { if (it != null) forgetFound(scope) }
    }

    /**
     * What was removed before the database broke is removed in the new one as well. A row can wait there
     * for its file already, from a file with edits, and that file is not back but was removed.
     */
    private fun withRemoved(scope: String, plan: GalleryPlan): GalleryPlan {
        val lost = database.removed.lost(scope).ifEmpty { return plan }.mapTo(HashSet()) { it.name to it.version }
        val removed = plan.newPlaces.filter { (it.name to it.version) in lost }.mapTo(HashSet(), PlaceRow::photo)
        fun PhotoRow.isRemoved() = id in removed && state == PhotoRow.HERE && !onServer
        return plan.with(
            plan.newPhotos.map { if (it.isRemoved()) it.copy(state = PhotoRow.REMOVED) else it },
            plan.changedPhotos.map { if (it.isRemoved() && photo(scope, it.id)?.state == PhotoRow.GONE) it.copy(state = PhotoRow.REMOVED) else it },
        )
    }

    private fun forgetFound(scope: String) {
        val lost = database.removed.lost(scope).ifEmpty { return }
        val here = reading.removedFiles()[scope].orEmpty().mapTo(HashSet()) { it.name to it.version }
        database.removed.found(scope, lost.filterTo(HashSet()) { (it.name to it.version) in here })
    }

    /** Compares and writes in one transaction, if others write all the time. */
    fun update(scope: String, compare: (Rows) -> GalleryPlan): Pair<GalleryPlan, List<Renamed>> = writing.run {
        changePhotos {
            val plan = withRemoved(scope, compare(rows(scope)))
            write(scope, plan)
            plan to if (plan.isEmpty) emptyList() else mergeSameContent(scope)
        }
    }.also { forgetFound(scope) }

    private fun SQLiteDatabase.write(scope: String, plan: GalleryPlan) {
        compileStatement(
            "INSERT INTO photos ($COLUMNS, scope) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).use { insert ->
            for (photo in plan.newPhotos) {
                bind(insert, valuesOf(photo) + scope)
                insert.executeInsert()
            }
        }
        for (photo in plan.changedPhotos) save(photo)
        compileStatement(
            "DELETE FROM places WHERE volume = ? AND mediaId = ? AND EXISTS (SELECT 1 FROM photos WHERE id = places.photo AND scope = ?)",
        ).use { delete ->
            for (spot in plan.deadPlaces) {
                bind(delete, listOf(spot.volume, spot.mediaId, scope))
                delete.executeUpdateDelete()
            }
        }
        compileStatement(
            "INSERT OR REPLACE INTO places (photo, volume, mediaId, folder, name, size, taken, version, dated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).use { insert ->
            for (place in plan.newPlaces) {
                bind(
                    insert,
                    listOf(
                        place.photo, place.spot.volume, place.spot.mediaId, place.folder, place.name, place.size,
                        place.taken, place.version, place.isRead,
                    ),
                )
                insert.executeInsert()
            }
        }
    }

    /** Photos whose date in the file nobody has read yet, the newest first. */
    fun undated(scope: String): List<PlaceRow> = all(
        "SELECT $PLACE FROM places JOIN photos ON photos.id = places.photo WHERE scope = ? AND state = '${PhotoRow.HERE}' AND dated = 0 ORDER BY added DESC",
        scope, make = ::placeOf,
    )

    /** The dates that were found in these files, or null. Returns whether a photo has another one now. */
    fun keepDates(scope: String, dates: Map<PlaceRow, Long?>): Boolean = writing.run {
        inTransaction {
            dates.count { (place, date) ->
                // The file may have changed, or the photo may belong to another library now.
                val isSame = change(
                    this, "UPDATE places SET dated = 1 WHERE volume = ? AND mediaId = ? AND version = ? AND photo = ?" +
                        " AND EXISTS (SELECT 1 FROM photos WHERE id = places.photo AND scope = ?)",
                    listOf(place.spot.volume, place.spot.mediaId, place.version, place.photo, scope),
                ) > 0
                isSame && date != null &&
                    change(
                        this, "UPDATE photos SET fileDate = coalesce(fileDate, taken), taken = ? WHERE scope = ? AND id = ? AND taken IS NOT ?",
                        listOf(date, scope, place.photo, date),
                    ) > 0
            } > 0
        }
    }

    private fun valuesOf(photo: PhotoRow): List<Any?> = photo.run {
        listOf(id, state, sha256, name, type, size, width, height, taken, added, album, kind, rule, replacedBy, onServer, fileDate)
    }

    private fun SQLiteDatabase.save(photo: PhotoRow) {
        val names = COLUMNS.split(", ").drop(1).joinToString { "$it = ?" }
        compileStatement("UPDATE photos SET $names WHERE id = ?").use { update ->
            bind(update, valuesOf(photo).drop(1) + photo.id)
            update.executeUpdateDelete()
        }
    }

    // One photo.

    fun photo(scope: String, id: String): PhotoRow? =
        first("SELECT $COLUMNS FROM photos WHERE scope = ? AND id = ?", scope, id, make = ::photoOf)

    /** By its place, if the file was not changed since then, and otherwise by its content. */
    fun find(scope: String, spot: Spot?, version: String, sha256: String?): PhotoRow? {
        val here = spot?.let {
            first(
                "SELECT $COLUMNS FROM photos WHERE scope = ? AND id IN " +
                    "(SELECT photo FROM places WHERE volume = ? AND mediaId = ? AND version = ?)",
                scope, it.volume, it.mediaId.toString(), version, make = ::photoOf,
            )
        }
        if (here != null && (here.sha256 == null || sha256 == null || here.sha256 == sha256)) return here
        return sha256?.let {
            first(
                "SELECT $COLUMNS FROM photos WHERE scope = ? AND sha256 = ? ORDER BY state = '${PhotoRow.OLD}', added LIMIT 1",
                scope, it, make = ::photoOf,
            )
        }
    }

    fun marks(photo: String, project: String): MarkRow? =
        first("SELECT $MARKS FROM inProjects WHERE photo = ? AND project = ?", photo, project, make = ::markOf)
            ?.copy(markedAt = markedAt(photo, project))

    /** When the oldest mark was set that waits for the server. */
    private fun markedAt(photo: String, project: String): Long? = all(
        "SELECT at, dataJson FROM changes WHERE kind = 'phone-marks' AND photo = ? AND project = ?", photo, project,
    ) { row -> timesOf(row.getString(1)).ifEmpty { listOf(row.getLong(0)) } }.flatten().minOrNull()

    /** The interface writes `{"times": {"rating": 1766600000000}}`. Without it, all are as old as the change. */
    private fun timesOf(data: String?): List<Long> = try {
        val times = JSONObject(data ?: "{}").optJSONObject("times") ?: JSONObject()
        times.keys().asSequence().map { times.optLong(it) }.filter { it > 0 }.toList()
    } catch (_: JSONException) {
        emptyList()
    }

    /** Whether the photo has edits in any project. */
    fun hasEdits(photo: String) = count(
        "SELECT EXISTS (SELECT 1 FROM inProjects WHERE photo = ? AND editsJson IS NOT NULL AND trim(editsJson) NOT IN ('', 'null', '{}'))",
        photo,
    ) > 0

    /** Rows with the same content become one. */
    fun keepChecksum(scope: String, id: String, sha256: String): List<Renamed> = writing.run {
        changePhotos {
            val changed = compileStatement("UPDATE photos SET sha256 = ? WHERE scope = ? AND id = ? AND sha256 IS NOT ?").use {
                bind(it, listOf(sha256, scope, id, sha256))
                it.executeUpdateDelete()
            }
            if (changed == 0) emptyList() else mergeSameContent(scope, sha256)
        }
    }

    /** A file whose photo the server does not seem to have, or that nobody can ask about without a checksum. */
    class Unsent(val photo: String, val mediaId: Long, val version: String, val sha256: String?)

    fun unsent(scope: String): List<Unsent> = all(
        "SELECT photos.id, mediaId, version, sha256 FROM photos JOIN places ON places.photo = photos.id" +
            " WHERE scope = ? AND (onServer = 0 OR sha256 IS NULL) AND state IN ('${PhotoRow.HERE}', '${PhotoRow.GONE}')",
        scope,
    ) { Unsent(it.getString(0), it.getLong(1), it.getString(2), it.getString(3)) }

    private fun SQLiteDatabase.mergeSameContent(scope: String, only: String? = null): List<Renamed> {
        val several = if (only != null) {
            listOf(only)
        } else {
            all("SELECT sha256 FROM photos WHERE scope = ? AND sha256 IS NOT NULL GROUP BY sha256 HAVING count(*) > 1", scope) { it.getString(0) }
        }
        return several.flatMap { sha256 ->
            val same = all(
                "SELECT $COLUMNS FROM photos WHERE scope = ? AND sha256 = ? " +
                    // What the server or a project knows keeps its ID.
                    "ORDER BY onServer DESC, EXISTS (SELECT 1 FROM inProjects WHERE photo = photos.id) DESC, state = '${PhotoRow.OLD}', added, id",
                scope, sha256, make = ::photoOf,
            )
            same.drop(1).mapNotNull { rename(scope, it.id, same[0].id) }
        }
    }

    /**
     * What the server says about photos: whether it has them, and under which ID. An ID changes
     * in all tables in one step. Null if every row said so already.
     */
    fun follow(scope: String, photos: List<Said>): List<Renamed>? = writing.run {
        changePhotos {
            var changed = false
            val renamed = photos.mapNotNull { said ->
                val renamed = said.assetId?.let { rename(scope, said.id, it) }
                val now = photo(scope, renamed?.to ?: said.id)
                // Only the gallery knows whether a file is gone, and which ones are old.
                val state = when (now?.state) {
                    PhotoRow.GONE, PhotoRow.OLD -> now.state
                    PhotoRow.REMOVED -> if (said.onServer) said.state else now.state
                    else -> said.state
                }
                val next = now?.copy(onServer = said.onServer, state = state, sha256 = now.sha256 ?: said.sha256)
                if (next != null && next != now) {
                    save(next)
                    changed = true
                }
                renamed
            }
            if (changed || renamed.isNotEmpty()) renamed else null
        }
    }

    /** Null if nothing has changed. */
    private fun SQLiteDatabase.rename(scope: String, from: String, to: String): Renamed? {
        if (from == to) return null
        val old = photo(scope, from) ?: return null
        val there = first("SELECT scope FROM photos WHERE id = ?", to) { it.getString(0) }
        // Of another server or account, whose rows nobody touches here.
        if (there != null && there != scope) return null
        if (there == null) {
            execSQL("UPDATE photos SET id = ? WHERE id = ?", arrayOf(to, from))
        } else {
            save(PhotoRow.merge(photo(scope, to)!!, old))
            execSQL("DELETE FROM photos WHERE id = ?", arrayOf(from))
        }
        execSQL("UPDATE photos SET replacedBy = ? WHERE replacedBy = ? AND id <> ?", arrayOf(to, from, to))
        execSQL("UPDATE places SET photo = ? WHERE photo = ?", arrayOf(to, from))
        for ((project, marks) in all("SELECT project, $MARKS FROM inProjects WHERE photo = ?", from) { it.getString(0) to markOf(it, 1) }) {
            val other = marks(to, project)
            if (other != null) keepOlderEdits(scope, project, to to other, from to marks)
            val row = ContentValues().apply {
                val merged = if (other == null) marks else MarkRow.merge(other, marks.copy(markedAt = markedAt(from, project)))
                put("project", project)
                put("photo", to)
                put("rating", merged.rating)
                put("label", merged.label)
                put("flag", merged.flag)
                put("editsJson", merged.edits)
                put("addedAt", merged.addedAt)
                put("updatedAt", merged.updatedAt)
            }
            insertWithOnConflict("inProjects", null, row, SQLiteDatabase.CONFLICT_REPLACE).let { check(it >= 0) }
        }
        execSQL("DELETE FROM inProjects WHERE photo = ?", arrayOf(from))
        execSQL(
            "UPDATE OR REPLACE facts SET name = substr(name, 1, 42) || ? WHERE scope = ? AND name > 'left/' AND name < 'left0' AND substr(name, 43) = ?",
            arrayOf(to, scope, from),
        )
        // One of two rows is still in the project, so the photo is.
        execSQL(
            "DELETE FROM facts WHERE scope = ? AND name IN (SELECT 'left/' || project || '/' || photo FROM inProjects WHERE photo = ?)",
            arrayOf(scope, to),
        )
        // No change is ever dropped here. Both photos may have some.
        execSQL("UPDATE changes SET photo = ? WHERE photo = ?", arrayOf(to, from))
        // An order of photos, for example, names them inside. IDs are long enough to be found as text.
        if (UUID_FORM.matches(from)) {
            for (table in listOf("changes", "projects")) {
                execSQL("UPDATE $table SET dataJson = replace(dataJson, ?, ?) WHERE scope = ? AND instr(dataJson, ?) > 0", arrayOf(from, to, scope, from))
            }
        }
        return Renamed(from, to)
    }

    /** As on the server: if both photos were edited, the later edits count, and the others become a version. */
    private fun SQLiteDatabase.keepOlderEdits(scope: String, project: String, one: Pair<String, MarkRow>, two: Pair<String, MarkRow>) {
        val (new, old) = if ((two.second.updatedAt ?: 0) > (one.second.updatedAt ?: 0)) two to one else one to two
        val edits = editsOf(old.second.edits) ?: return
        // Without any, the older ones stay. After a reset there are some, and they are empty.
        if (new.second.edits == null || edits.toString() == editsOf(new.second.edits)?.toString()) return
        // Edits that no change waits for are those of the server, which looks after them itself.
        val at = first(
            "SELECT at FROM changes WHERE scope = ? AND kind = 'phone-edits' AND project = ? AND photo = ? ORDER BY at DESC LIMIT 1", scope, project, old.first,
        ) { it.getLong(0) } ?: return
        // The names that the server gives look the same.
        val time = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date(at))
        execSQL(
            "INSERT INTO changes (id, scope, kind, project, photo, dataJson, at) VALUES (?, ?, 'version', ?, ?, ?, ?)",
            arrayOf(newId(), scope, project, one.first, JSONObject().put("name", "${Build.MODEL}, $time UTC").put("adjustments", edits).toString(), at),
        )
    }

    private fun editsOf(json: String?): JSONObject? = try {
        json?.let(::JSONObject)?.optJSONObject("quick_fix")?.takeIf { it.length() > 0 }
    } catch (_: JSONException) {
        null
    }

    // What the backup and "Free up space" ask for.

    /** Checksums of photos, to ask the server what it has of them. Not only of those that it does not have. */
    fun checksums(scope: String, all: Boolean): Map<String, String> = all(
        "SELECT id, sha256 FROM photos WHERE scope = ? AND sha256 IS NOT NULL AND state <> '${PhotoRow.OLD}'" +
            if (all) "" else " AND onServer = 0 AND state = '${PhotoRow.HERE}'",
        scope,
    ) { it.getString(0) to it.getString(1) }.toMap()

    /** Which files may not leave the phone, because changes wait for them. Of all accounts, as a file is the same for all. */
    fun waiting(): WaitingChanges {
        val changed = "(SELECT photo FROM changes WHERE photo IS NOT NULL)"
        return WaitingChanges(
            all("SELECT DISTINCT photo FROM changes WHERE photo IS NOT NULL") { it.getString(0) }.toSet(),
            all("SELECT volume, mediaId FROM places WHERE photo IN $changed") { Spot(it.getString(0), it.getLong(1)) }.toSet(),
            all("SELECT sha256 FROM photos WHERE sha256 IS NOT NULL AND id IN $changed") { it.getString(0) }.toSet(),
        )
    }

    private inline fun <T> all(sql: String, vararg values: String, make: (Cursor) -> T): List<T> =
        reading.rawQuery(sql, values).use { row -> buildList { while (row.moveToNext()) add(make(row)) } }

    private inline fun <T> first(sql: String, vararg values: String, make: (Cursor) -> T): T? =
        reading.rawQuery(sql, values).use { row -> if (row.moveToFirst()) make(row) else null }

    private fun photoOf(row: Cursor) = PhotoRow(
        id = row.getString(0),
        state = row.getString(1),
        sha256 = row.getString(2),
        // The interface can leave out what it does not know, such as on a new phone.
        name = row.getString(3).orEmpty(),
        type = row.getString(4).orEmpty(),
        size = row.getLong(5),
        width = row.getInt(6),
        height = row.getInt(7),
        taken = row.getLong(8),
        added = row.getLong(9),
        album = row.getString(10),
        kind = row.getString(11),
        rule = row.getString(12),
        replacedBy = row.getString(13),
        onServer = row.getInt(14) != 0,
        fileDate = if (row.isNull(15)) null else row.getLong(15),
    )

    private fun placeOf(row: Cursor) = PlaceRow(
        row.getString(0), Spot(row.getString(1), row.getLong(2)), row.getString(3), row.getString(4).orEmpty(),
        row.getLong(5), row.getLong(6), row.getString(7).orEmpty(), if (row.isNull(8)) null else row.getInt(8) != 0,
    )

    private fun markOf(row: Cursor, start: Int = 0): MarkRow {
        fun number(column: Int) = if (row.isNull(start + column)) null else row.getLong(start + column)
        return MarkRow(
            number(0)?.toInt(), row.getString(start + 1), row.getString(start + 2), row.getString(start + 3), number(4), number(5),
        )
    }

    companion object {
        private const val COLUMNS =
            "id, state, sha256, name, type, size, width, height, taken, added, album, kind, rule, replacedBy, onServer, fileDate"
        private const val PLACE =
            "places.photo, places.volume, places.mediaId, places.folder, places.name, places.size, places.taken, places.version, places.dated"
        private const val WITHOUT_PLACE =
            "state <> '${PhotoRow.OLD}' AND NOT EXISTS (SELECT 1 FROM places WHERE places.photo = photos.id)"

        /** Whose library the phone shows without an account, see `takeOver.ts`. */
        private const val OWNER = "owner"

        /** Older versions of SQLite take 999 values. */
        private const val IDS_AT_ONCE = 500
        private const val MARKS = "rating, label, flag, editsJson, addedAt, updatedAt"
        private val OF_PHOTOS = Regex("""\b(UPDATE(\s+OR\s+\w+)?|INTO|DELETE\s+FROM)\s+(main\.)?["'`\[]?(photos|places)\b""", RegexOption.IGNORE_CASE)
        private val UUID_FORM = Regex("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")

        /** Stars and projects only ask for photos. With many removed ones, that has to stay quick. */
        fun changesPhotos(sql: String) = OF_PHOTOS.containsMatchIn(sql)

        fun isId(id: String) = UUID_FORM.matches(id)

        fun newId() = UUID.randomUUID().toString()
    }
}
