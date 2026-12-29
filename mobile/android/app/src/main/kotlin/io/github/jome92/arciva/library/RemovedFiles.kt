package io.github.jome92.arciva.library

import java.io.File
import java.io.IOException
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** The file of a photo that the user has removed from Arciva. */
data class RemovedFile(val spot: Spot, val name: String?, val version: String?)

/**
 * Which files the user has removed from Arciva, beside the database. If that breaks, a new one
 * begins, and the gallery would bring these photos back, and the backup would send them. The
 * scopes are those of the database, so no account learns anything about another one.
 */
class RemovedFiles(private val file: File) {
    private class State(val now: Map<String, Set<RemovedFile>>, val lost: Map<String, Set<RemovedFile>>)

    private var known: State? = null
    private val state get() = known ?: read().also { known = it }

    /** What the database says, or some more if the app ended before it did. */
    val now: Map<String, Set<RemovedFile>> @Synchronized get() = state.now

    /**
     * Before the database says so. `all` has those of before the change as well, so that a break
     * at any moment leaves too many of them and never too few.
     */
    @Synchronized
    @Throws(IOException::class)
    fun keep(all: Map<String, Set<RemovedFile>>) {
        if (all != state.now) write(State(all, state.lost))
    }

    /** The database cannot be read any more. What was removed counts until its photos are found again. */
    @Synchronized
    fun databaseIsLost() {
        val before = state
        val lost = (before.now.keys + before.lost.keys).associateWith { before.now[it].orEmpty() + before.lost[it].orEmpty() }
        if (before.now.isEmpty()) return
        val next = State(emptyMap(), lost)
        try {
            write(next)
        } catch (_: IOException) {
            // The next change writes it.
            known = next
        }
    }

    /** Of a database that is gone, and not found in the gallery since then. */
    @Synchronized
    fun lost(scope: String): Set<RemovedFile> = state.lost[scope].orEmpty()

    /** The database says it again. */
    @Synchronized
    fun found(scope: String, files: Set<RemovedFile>) {
        if (files.isEmpty()) return
        val left = state.lost + (scope to lost(scope) - files)
        try {
            write(State(state.now, left.filterValues { it.isNotEmpty() }))
        } catch (_: IOException) {
            // They have rows now, which count more.
        }
    }

    /** See [LibraryStore.moveScope]. */
    @Synchronized
    @Throws(IOException::class)
    fun moveScopes(old: String, new: String) {
        if (state.lost.keys.none { it.startsWith(old) }) return
        write(State(state.now, state.lost.mapKeys { (scope) -> if (scope.startsWith(old)) new + scope.removePrefix(old) else scope }))
    }

    private fun read(): State = try {
        val all = JSONObject(file.readText())
        State(filesOf(all.getJSONObject("now")), filesOf(all.getJSONObject("lost")))
    } catch (_: IOException) {
        State(emptyMap(), emptyMap())
    } catch (_: JSONException) {
        State(emptyMap(), emptyMap())
    }

    private fun filesOf(all: JSONObject): Map<String, Set<RemovedFile>> = all.keys().asSequence().associateWith { scope ->
        val files = all.getJSONArray(scope)
        (0 until files.length()).map(files::getJSONArray).mapTo(LinkedHashSet()) { one ->
            fun text(at: Int) = if (one.isNull(at)) null else one.getString(at)
            RemovedFile(Spot(one.getString(0), one.getLong(1)), text(2), text(3))
        }
    }

    private fun jsonOf(all: Map<String, Set<RemovedFile>>) = JSONObject().apply {
        for ((scope, files) in all) {
            put(scope, JSONArray(files.map { JSONArray(listOf(it.spot.volume, it.spot.mediaId, it.name ?: JSONObject.NULL, it.version ?: JSONObject.NULL)) }))
        }
    }

    /** All of it, or the file of before. */
    private fun write(next: State) {
        if (next.now.isEmpty() && next.lost.isEmpty()) {
            if (file.exists() && !file.delete()) throw IOException("The list of removed photos cannot be deleted.")
        } else {
            val new = File("${file.path}.new")
            new.outputStream().use {
                it.write(JSONObject().put("now", jsonOf(next.now)).put("lost", jsonOf(next.lost)).toString().toByteArray())
                it.fd.sync()
            }
            if (!new.renameTo(file)) throw IOException("The list of removed photos cannot be saved.")
        }
        known = next
    }
}
