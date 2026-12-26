package io.github.jome92.arciva.backup

import android.content.Context
import androidx.core.content.edit
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.text
import org.json.JSONArray
import org.json.JSONObject

/** What the user has chosen, and how the last run ended. */
class BackupSettings(private val context: Context) {
    private val stored = context.getSharedPreferences("backup", Context.MODE_PRIVATE)

    init {
        // Several parts of the app open the settings at the same time.
        synchronized(LOCK) { if (!stored.contains(RULES)) takeOver() }
    }

    /** The settings of versions without rules become the first one. */
    private fun takeOver() {
        val mobileData = if (stored.contains("mobile-data")) stored.getBoolean("mobile-data", false) else null
        val rules = BackupRules.fromOldSettings(stored.getString(ACCOUNT, null), stored.getStringSet("albums", null), mobileData)
        stored.edit(commit = true) {
            putString(RULES, BackupRules.write(rules))
            putString(SERVER, Server.saved(context))
            remove("mobile-data")
            remove("albums")
        }
    }

    var rules: List<Rule>
        get() = BackupRules.read(stored.getString(RULES, null) ?: "[]")
        set(value) = stored.edit(commit = true) { putString(RULES, BackupRules.write(value)) }

    /** Without an account, the rules wait until the user confirms them. */
    val enabled get() = account != null && rules.isNotEmpty()

    /** The account that gets the photos. Nobody else who logs in on this device does. */
    val account: String?
        get() = stored.getString(ACCOUNT, null)?.takeIf { stored.getString(SERVER, null) == Server.saved(context) }

    /** The rules now count for this account of the server that is chosen. */
    fun connect(account: String) = stored.edit(commit = true) {
        putString(ACCOUNT, account)
        putString(SERVER, Server.saved(context))
        remove(PROBLEM)
    }

    /** The rules stay. */
    fun disconnect() = stored.edit(commit = true) { remove(ACCOUNT) }

    val imports: List<ImportFolder>
        get() {
            val all = JSONArray(stored.getString("imports", "[]"))
            return (0 until all.length()).map(all::getJSONObject).map {
                ImportFolder(it.getString("path"), it.getString("account"), it.text("project"), it.text("title"))
            }
        }

    /** Copies of cards follow the first rule, which has the network that was chosen before there were rules. */
    val importsMobile get() = rules.firstOrNull()?.mobileData ?: false

    /** The backup sends these photos also if it is off for all others. */
    fun addImport(account: String, path: String, project: String?, title: String?) {
        val all = imports.filterNot { it.path == path } + ImportFolder(path, account, project, title)
        val json = all.map {
            JSONObject().put("path", it.path).put("account", it.account).put("project", it.project).put("title", it.title)
        }
        stored.edit(commit = true) { putString("imports", JSONArray(json).toString()) }
    }

    fun forgetImports() = stored.edit(commit = true) { remove("imports") }

    /** Why the last run could not go on. */
    var problem: String?
        get() = stored.getString(PROBLEM, null)
        set(value) = stored.edit { putString(PROBLEM, value) }

    /** When everything was on the server, in milliseconds. */
    var completedAt: Long
        get() = stored.getLong("completed-at", 0)
        set(value) = stored.edit { putLong("completed-at", value) }

    private companion object {
        val LOCK = Any()
        const val RULES = "rules"
        const val ACCOUNT = "account"
        const val SERVER = "server"
        const val PROBLEM = "problem"
    }
}
