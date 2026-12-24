package io.github.jome92.arciva.backup

import android.content.Context
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject

/** Photos of a card that were copied to the phone, and the project they belong to. */
class ImportFolder(val path: String, val account: String, val project: String?, val title: String?)

/** What the user has chosen, and how the last run ended. */
class BackupSettings(context: Context) {
    private val stored = context.getSharedPreferences("backup", Context.MODE_PRIVATE)

    val enabled get() = account != null

    /** The account that gets the photos. Nobody else who logs in on this device does. */
    var account: String?
        get() = stored.getString("account", null)
        set(value) = stored.edit(commit = true) { putString("account", value) }

    var mobileData: Boolean
        get() = stored.getBoolean("mobile-data", false)
        set(value) = stored.edit(commit = true) { putBoolean("mobile-data", value) }

    /** IDs of the albums. Null until the user has chosen: then it is the camera. */
    var albums: Set<String>?
        get() = stored.getStringSet("albums", null)
        set(value) = stored.edit(commit = true) { putStringSet("albums", value) }

    val imports: List<ImportFolder>
        get() {
            val all = JSONArray(stored.getString("imports", "[]"))
            return (0 until all.length()).map(all::getJSONObject).map {
                ImportFolder(it.getString("path"), it.getString("account"), it.text("project"), it.text("title"))
            }
        }

    /** The backup sends these photos also if it is off for all others. */
    fun addImport(account: String, path: String, project: String?, title: String?) {
        val all = imports.filterNot { it.path == path } + ImportFolder(path, account, project, title)
        val json = all.map {
            JSONObject().put("path", it.path).put("account", it.account).put("project", it.project).put("title", it.title)
        }
        stored.edit(commit = true) { putString("imports", JSONArray(json).toString()) }
    }

    fun forgetImports() = stored.edit(commit = true) { remove("imports") }

    private fun JSONObject.text(name: String) = if (isNull(name)) null else getString(name)

    /** Why the last run could not go on. */
    var problem: String?
        get() = stored.getString("problem", null)
        set(value) = stored.edit { putString("problem", value) }

    /** When everything was on the server, in milliseconds. */
    var completedAt: Long
        get() = stored.getLong("completed-at", 0)
        set(value) = stored.edit { putLong("completed-at", value) }
}
