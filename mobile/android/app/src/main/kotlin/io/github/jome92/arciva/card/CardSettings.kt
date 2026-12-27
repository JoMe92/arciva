package io.github.jome92.arciva.card

import android.content.Context
import androidx.core.content.edit
import io.github.jome92.arciva.backup.BackupQueue
import org.json.JSONArray
import org.json.JSONObject

/** What the user wants to have imported. */
data class CardImport(
    val tree: String,
    val name: String,
    val account: String,
    /** The project for the photos. Without one, they go into the library only. */
    val project: String?,
    /** If the project is new. The server may not know it yet. */
    val title: String?,
    /** To the phone first. The backup sends them later. */
    val copy: Boolean,
    /** Where on the phone. */
    val folder: String,
    val photos: Int,
    /** The user has said yes to mobile data for this import. */
    val mobileData: Boolean = false,
    /** Knowing that it is more than what is left of the month. */
    val pastLimit: Boolean = false,
) {
    companion object {
        /** A folder of its own for each import, so that the backup knows its project. */
        fun folder(title: String): String {
            val name = title.map { if (it.isLetterOrDigit() || it in " -_.,()&") it else ' ' }
                .joinToString("").trim(' ', '.').take(60).trim().ifEmpty { "Import" }
            return "${BackupQueue.IMPORTS}/$name"
        }
    }
}

/** The import of a card that runs, or the last one. */
class CardSettings(context: Context) {
    private val stored = context.getSharedPreferences("card", Context.MODE_PRIVATE)

    var current: CardImport?
        get() = stored.getString("import", null)?.let(::JSONObject)?.run {
            CardImport(
                getString("tree"),
                getString("name"),
                getString("account"),
                text("project"),
                text("title"),
                getBoolean("copy"),
                getString("folder"),
                getInt("photos"),
                optBoolean("mobileData"),
                optBoolean("pastLimit"),
            )
        }
        set(value) = stored.edit(commit = true) {
            clear()
            if (value != null) {
                putString("import", json(value))
            }
        }

    private fun json(value: CardImport) = JSONObject()
        .put("tree", value.tree).put("name", value.name).put("account", value.account)
        .put("project", value.project).put("title", value.title).put("copy", value.copy)
        .put("folder", value.folder).put("photos", value.photos)
        .put("mobileData", value.mobileData).put("pastLimit", value.pastLimit).toString()

    var finished: Boolean
        get() = stored.getBoolean("finished", false)
        set(value) = stored.edit { putBoolean("finished", value) }

    var problem: String?
        get() = stored.getString("problem", null)
        set(value) = stored.edit { putString("problem", value) }

    var done: Int
        get() = stored.getInt("done", 0)
        set(value) = stored.edit { putInt("done", value) }

    /** How many copies only this app sees, and not after it was installed again. */
    var besides: Int
        get() = stored.getInt("besides", 0)
        set(value) = stored.edit { putInt("besides", value) }

    /** What was still to be sent at the last look, for the question about mobile data. */
    var bytesLeft: Long
        get() = stored.getLong("bytesLeft", 0)
        set(value) = stored.edit { putLong("bytesLeft", value) }

    /** What the user has answered to the question about mobile data. */
    fun allow(mobileData: Boolean, pastLimit: Boolean) {
        current?.let { card ->
            stored.edit(commit = true) { putString("import", json(card.copy(mobileData = mobileData, pastLimit = pastLimit))) }
        }
    }

    val failures: JSONArray get() = JSONArray(stored.getString("failures", "[]"))

    fun addFailure(name: String, reason: String) = stored.edit {
        putString("failures", failures.put(JSONObject().put("name", name).put("reason", reason)).toString())
    }

    /** Each run tries all of them again. */
    fun clearFailures() = stored.edit(commit = true) { remove("failures") }

    /** Goes on with the same card, for example after it was put in again. */
    fun tryAgain() = stored.edit(commit = true) {
        remove("finished")
        remove("problem")
    }

    private fun JSONObject.text(name: String) = if (isNull(name)) null else getString(name)
}
