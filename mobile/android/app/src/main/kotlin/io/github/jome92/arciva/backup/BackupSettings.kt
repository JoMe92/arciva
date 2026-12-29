package io.github.jome92.arciva.backup

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.card.CardImport
import io.github.jome92.arciva.text
import org.json.JSONArray
import org.json.JSONObject

/** The backup as one account sees it. */
data class Seen(
    val rules: List<Rule>,
    val enabled: Boolean,
    /** Somebody else backs up this phone. */
    val othersBackup: Boolean,
    /** The rules are only the albums of somebody else, see [RuleOwners.isOffer]. */
    val isOffer: Boolean,
    val problem: String?,
    val completedAt: Long,
)

/** What the user has chosen, and how the last run ended. */
class BackupSettings(private val stored: SharedPreferences, private val server: () -> String?) {
    constructor(context: Context) :
        this(context.getSharedPreferences("backup", Context.MODE_PRIVATE), { Server.saved(context) })

    init {
        // Several parts of the app open the settings at the same time.
        synchronized(LOCK) {
            if (!stored.contains(RULES)) takeOver()
            if (!stored.contains(OWNER) && stored.contains(ACCOUNT)) noteOwner()
        }
    }

    /** The settings of versions without rules become the first one. */
    private fun takeOver() {
        val mobileData = if (stored.contains("mobile-data")) stored.getBoolean("mobile-data", false) else null
        val rules = BackupRules.fromOldSettings(stored.getString(ACCOUNT, null), stored.getStringSet("albums", null), mobileData)
        stored.edit(commit = true) {
            putString(RULES, BackupRules.write(rules))
            putString(SERVER, server())
            remove("mobile-data")
            remove("albums")
        }
    }

    /**
     * Versions before this only knew whose backup is on. With several accounts on this phone, some
     * let that account take over the projects of somebody else, so each project is in doubt.
     */
    private fun noteOwner() {
        val projects = BackupRules.read(stored.getString(RULES, null) ?: "[]").mapNotNullTo(mutableSetOf(), Rule::project)
        stored.edit(commit = true) {
            putString(OWNER, "${stored.getString(SERVER, null)} ${stored.getString(ACCOUNT, null)}")
            putStringSet(DOUBTED, projects)
        }
    }

    /**
     * Projects of rules that may belong to somebody else. The backup asks the server for them and
     * never creates them. Empty after [trust].
     */
    val doubted: Set<String> get() = stored.getStringSet(DOUBTED, null).orEmpty()

    fun trust() = stored.edit(commit = true) { remove(DOUBTED) }

    private fun nameOf(account: String) = if (account == RuleOwners.PHONE) account else "${server()} $account"

    private val owners: RuleOwners
        get() = RuleOwners.read(
            stored.getString(OWNER, null), stored.getString(RULES, null), stored.getString(OTHERS, null), account != null,
        )

    private fun change(
        also: SharedPreferences.Editor.() -> Unit = {},
        action: (RuleOwners) -> RuleOwners,
    ) = synchronized(LOCK) {
        val before = owners
        val after = action(before)
        stored.edit(commit = true) {
            putString(RULES, BackupRules.write(after.rules))
            putString(OWNER, after.owner)
            putString(OTHERS, after.writeOthers())
            if (before.active && !after.active) remove(ACCOUNT)
            if (after.owner != before.owner) {
                // They were about the backup of somebody else.
                remove(PROBLEM)
                remove(COMPLETED)
            }
            also()
        }
    }

    /** The rules that count, of the account that gets the photos. */
    val rules: List<Rule> get() = account?.let { owners.of(nameOf(it)) }.orEmpty()

    /** What this account may see: its own rules, or the albums of the last ones without projects. */
    fun rulesFor(account: String): List<Rule> = rulesOf(account, owners)

    /** Without a server, the app starts with the camera, until the user chooses. */
    private fun rulesOf(account: String, now: RuleOwners) = now.shownTo(nameOf(account)).ifEmpty {
        if (account == RuleOwners.PHONE) listOf(BackupRules.CAMERA) else emptyList()
    }

    /** Whether [rulesFor] are only an offer, which this account has not changed or confirmed yet. */
    fun isOffer(account: String) = owners.isOffer(nameOf(account))

    /** All that this account may hear about the backup. Nobody else's state is in it. */
    fun seenBy(account: String?): Seen {
        val now = owners
        val name = account?.let(::nameOf)
        val isOwner = name != null && name == now.owner
        val on = isOwner && enabled
        return Seen(
            rules = account?.let { rulesOf(it, now) }.orEmpty(),
            enabled = on,
            othersBackup = !on && enabled,
            isOffer = name != null && now.isOffer(name),
            problem = if (isOwner) problem else null,
            completedAt = if (isOwner) completedAt else 0,
        )
    }

    /** Changes the rules of this account, and nothing about whose backup is on. */
    fun save(account: String, rules: List<Rule>) = change { it.with(nameOf(account), rules) }

    /** See [RuleOwners.takePhoneRules]. */
    fun takePhoneRules(account: String, projects: Map<String, String>, own: Pair<String, String?>?) {
        // The rows know their projects, and nobody has asked to send them. The folders stay taken, or
        // the next import with the same name would send what is in them.
        val left = imports.map {
            if (it.account == RuleOwners.PHONE) ImportFolder(it.path, ImportFolder.NOBODY, null, null, it.isCard) else it
        }
        change({ putString(IMPORTS, write(left)) }) { it.takePhoneRules(nameOf(account), projects, own) }
    }

    /** See [RuleOwners.givePhoneRules]. */
    fun givePhoneRules(account: String) = change { it.givePhoneRules(nameOf(account)) }

    /** See [RuleOwners.forget]. */
    fun forget(account: String) = change { it.forget(nameOf(account)) }

    /** The last rule of this account also turns off its backup. */
    fun remove(account: String, id: String?) = change { it.without(nameOf(account), id) }

    /** Without an account, the rules wait until the user confirms them. */
    val enabled get() = account != null && rules.isNotEmpty()

    /** The account that gets the photos. Nobody else who logs in on this device does. */
    val account: String?
        get() = stored.getString(ACCOUNT, null)?.takeIf { stored.getString(SERVER, null) == server() }

    /**
     * The rules of this account now count, on the server that is chosen. Those of anybody else wait.
     * All of it is one step, so that the phone is never without a backup in between.
     */
    fun connect(account: String, rules: List<Rule> = rulesFor(account)) {
        val also: SharedPreferences.Editor.() -> Unit = {
            putString(ACCOUNT, account)
            putString(SERVER, server())
            remove(PROBLEM)
        }
        change(also) { it.connect(nameOf(account), rules) }
    }

    /** The backup of this account is off, and its rules stay. */
    fun disconnect(account: String) = change { it.disconnect(nameOf(account)) }

    /** Whoever has the backup: the phone leaves its server. The rules stay. */
    fun disconnect() = stored.edit(commit = true) { remove(ACCOUNT) }

    val imports: List<ImportFolder>
        get() {
            val all = JSONArray(stored.getString(IMPORTS, "[]"))
            return (0 until all.length()).map(all::getJSONObject).map {
                ImportFolder(it.getString("path"), it.getString("account"), it.text("project"), it.text("title"), it.optBoolean("card"))
            }
        }

    /**
     * Copies of cards follow the first rule of whoever has imported them, also while the backup is off
     * for them. It has the network that was chosen before there were rules.
     */
    fun importsMobile(account: String) = owners.of(nameOf(account))?.firstOrNull()?.mobileData ?: false

    /** The backup sends these photos also if it is off for all others. */
    fun addImport(account: String, path: String, project: String?, title: String?, isCard: Boolean) {
        val (same, others) = imports.partition { it.path == path }
        // Copies of an earlier import may still wait in the same folder.
        val all = others + ImportFolder(path, account, project, title, isCard && same.all { it.isCard })
        stored.edit(commit = true) { putString(IMPORTS, write(all)) }
    }

    /** Two projects never share a folder, or photos that still wait would go to the wrong one. */
    fun freeFolder(title: String, account: String, project: String?): String {
        val folder = CardImport.folder(title)
        val taken = imports.filterNot { it.account == account && it.project == project }.map { it.path }
        return generateSequence(1) { it + 1 }.map { if (it == 1) folder else "$folder $it" }.first { it !in taken }
    }

    private fun write(imports: List<ImportFolder>) = JSONArray(
        imports.map {
            JSONObject().put("path", it.path).put("account", it.account).put("project", it.project).put("title", it.title)
                .put("card", it.isCard)
        },
    ).toString()

    /** Copies of cards from the time without a server. */
    val copiesOfPhone get() = imports.filter { it.account == RuleOwners.PHONE }

    /** The phone leaves its server. What was never for a server stays. */
    fun forgetImports() = stored.edit(commit = true) {
        putString(IMPORTS, write(imports.filterNot(ImportFolder::isForServer)))
    }

    /** Why the last run could not go on. */
    var problem: String?
        get() = stored.getString(PROBLEM, null)
        set(value) = stored.edit { putString(PROBLEM, value) }

    /** When everything was on the server, in milliseconds. */
    var completedAt: Long
        get() = stored.getLong(COMPLETED, 0)
        set(value) = stored.edit { putLong(COMPLETED, value) }

    /** The newest change of the gallery that a run has seen which went to its end. */
    var gallerySeen: GalleryChange?
        get() = GalleryChange.read(stored.getString(GALLERY_SEEN, null))
        set(value) = stored.edit { putString(GALLERY_SEEN, value?.write()) }

    private companion object {
        val LOCK = Any()
        const val RULES = "rules"
        const val IMPORTS = "imports"
        const val ACCOUNT = "account"
        const val SERVER = "server"
        const val PROBLEM = "problem"
        const val COMPLETED = "completed-at"
        const val GALLERY_SEEN = "gallery-seen"

        /** Whose rules those in `rules` are, and the rules of all others. */
        const val OWNER = "rules-owner"
        const val OTHERS = "rules-others"
        const val DOUBTED = "projects-in-doubt"
    }
}
