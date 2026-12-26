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
            stored.getString(ACCOUNT, null)?.let { putString(OWNER, nameOf(it)) }
            remove("mobile-data")
            remove("albums")
        }
    }

    private fun nameOf(account: String) = "${Server.saved(context)} $account"

    private val owners: RuleOwners
        get() {
            // A version that did not note the owner only knew whose backup is on.
            val owner = stored.getString(OWNER, null)
                ?: stored.getString(ACCOUNT, null)?.let { "${stored.getString(SERVER, null)} $it" }
            return RuleOwners.read(owner, stored.getString(RULES, null), stored.getString(OTHERS, null))
        }

    /** The rules that count, of the account that gets the photos. */
    val rules: List<Rule> get() = account?.let { owners.of(nameOf(it)) }.orEmpty()

    /** What this account may see: its own rules, or the albums of the last ones without projects. */
    fun rulesFor(account: String): List<Rule> = owners.shownTo(nameOf(account))

    fun hasRules(account: String) = owners.of(nameOf(account)).isNotEmpty()

    /** Whether the last state, such as the problem, is about the backup of this account. */
    fun isOwner(account: String) = owners.owner == nameOf(account)

    /**
     * Changes the rules of this account. If they were of somebody else before, those are kept
     * for them, and their backup waits until they turn it on again.
     */
    fun save(account: String, rules: List<Rule>) {
        val changed = owners.with(nameOf(account), rules)
        val isNew = !isOwner(account)
        stored.edit(commit = true) {
            putString(RULES, BackupRules.write(changed.rules))
            putString(OWNER, changed.owner)
            putString(OTHERS, changed.writeOthers())
            if (isNew) {
                remove(ACCOUNT)
                remove(PROBLEM)
                remove(COMPLETED)
            }
        }
    }

    /** Without an account, the rules wait until the user confirms them. */
    val enabled get() = account != null && rules.isNotEmpty()

    /** The account that gets the photos. Nobody else who logs in on this device does. */
    val account: String?
        get() = stored.getString(ACCOUNT, null)?.takeIf { stored.getString(SERVER, null) == Server.saved(context) }

    /** The rules of this account now count, on the server that is chosen. */
    fun connect(account: String, rules: List<Rule> = rulesFor(account)) {
        save(account, rules)
        stored.edit(commit = true) {
            putString(ACCOUNT, account)
            putString(SERVER, Server.saved(context))
            remove(PROBLEM)
        }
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

    /**
     * Copies of cards follow the first rule of whoever has imported them, also while the backup is off
     * for them. It has the network that was chosen before there were rules.
     */
    fun importsMobile(account: String) = owners.of(nameOf(account)).firstOrNull()?.mobileData ?: false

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
        get() = stored.getLong(COMPLETED, 0)
        set(value) = stored.edit { putLong(COMPLETED, value) }

    private companion object {
        val LOCK = Any()
        const val RULES = "rules"
        const val ACCOUNT = "account"
        const val SERVER = "server"
        const val PROBLEM = "problem"
        const val COMPLETED = "completed-at"

        /** Whose rules those in `rules` are, and the rules of all others. */
        const val OWNER = "rules-owner"
        const val OTHERS = "rules-others"
    }
}
