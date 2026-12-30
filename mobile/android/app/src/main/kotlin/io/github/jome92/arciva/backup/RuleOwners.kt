package io.github.jome92.arciva.backup

import org.json.JSONObject

/**
 * The rules of everybody who uses the backup on this phone, and whose backup is on. Several accounts
 * can take turns here, and nobody sees into which projects somebody else puts the photos. An account
 * is written as `<server> <account>`, as in [BackupLog].
 *
 * Only [connect] takes the backup from somebody else. All other changes are about the own rules.
 */
data class RuleOwners(
    /** Whose backup was on last. Null if there was none, or if an older version has not noted it. */
    val owner: String?,
    val rules: List<Rule>,
    /** Those of all others. An empty list says that somebody has removed all of them. */
    val others: Map<String, List<Rule>> = emptyMap(),
    /** Whether the backup of the owner is on. */
    val active: Boolean = false,
) {
    /** The rules that this account has made. Null if it never had any. */
    fun of(account: String): List<Rule>? = if (account == owner) rules else others[account]

    /**
     * What this account sees. Whoever never had rules is offered the albums of the last ones, but
     * hears nothing of their projects.
     */
    fun shownTo(account: String): List<Rule> {
        // The local gallery starts with the camera, regardless of which albums the cloud backs up.
        if (account == PHONE) return of(PHONE).orEmpty()
        return of(account) ?: offer.map { it.copy(project = null, title = null) }
    }

    /** Without anybody who had the backup, the rules from the time without a server. */
    private val offer get() = rules.ifEmpty { others[PHONE].orEmpty() }

    /** Whether these are only the albums of somebody else. A new rule then begins a list of its own. */
    fun isOffer(account: String) = account != PHONE && of(account) == null && offer.isNotEmpty()

    /** The rules of this account change. The backup of anybody else goes on as before. */
    fun with(account: String, new: List<Rule>): RuleOwners =
        if (account == owner) copy(rules = new) else copy(others = others + (account to new))

    /** Without any rule, there is nothing to back up any more. */
    fun without(account: String, id: String?): RuleOwners {
        val left = with(account, shownTo(account).filterNot { it.id == id })
        return if (left.of(account).isNullOrEmpty()) left.disconnect(account) else left
    }

    /**
     * The library of the phone belongs to this account from now on, so its rules do as well, with the
     * projects that are in `projects` by their ID on the phone. They wait until the user confirms them.
     * Those without a project lead to `own`, the one that the app has made for them. Without any rule,
     * the phone has begun with the camera. The phone keeps the albums only. Called again, it changes nothing.
     */
    fun takePhoneRules(account: String, projects: Map<String, String>, own: Pair<String, String?>? = null): RuleOwners {
        val phone = others[PHONE]?.takeIf { it.isNotEmpty() } ?: if (own == null) return this else listOf(BackupRules.CAMERA)
        val left = copy(others = others + (PHONE to phone.map { it.copy(project = null, title = null) }))
        if (of(account) != null || (own == null && phone.all { it.project == null })) return left
        return left.with(
            account,
            phone.map { rule ->
                val project = rule.project
                when {
                    project == null -> rule.copy(project = own?.first, title = own?.second)
                    // The user has deleted it on the phone.
                    project !in projects -> rule.copy(project = null, title = null)
                    else -> rule.copy(project = projects[project])
                }
            },
        )
    }

    /** This account leaves its library to the phone, which goes on with the same albums and projects. */
    fun givePhoneRules(account: String): RuleOwners = of(account)?.let { with(PHONE, it) } ?: this

    /** Nothing of this account stays, and its backup is off. */
    fun forget(account: String): RuleOwners =
        if (account == owner) copy(owner = null, rules = emptyList(), active = false) else copy(others = others - account)

    /** The backup of this account is on now, and that of anybody else waits with its rules. */
    fun connect(account: String, new: List<Rule>): RuleOwners =
        if (account == owner) {
            copy(rules = new, active = true)
        } else {
            RuleOwners(account, new, others + kept() - account, active = true)
        }

    /** Also those of which nobody knows the owner. */
    private fun kept() = if (rules.isEmpty() && owner == null) emptyMap() else mapOf((owner ?: UNKNOWN) to rules)

    /** Nobody turns off the backup of somebody else. */
    fun disconnect(account: String): RuleOwners = if (account == owner) copy(active = false) else this

    fun writeOthers(): String = JSONObject(others.mapValues { BackupRules.write(it.value) }).toString()

    companion object {
        /** Stands for the account while the app has no server. The rules then belong to the phone. */
        const val PHONE = ""

        private const val UNKNOWN = "?"

        fun read(owner: String?, rules: String?, others: String?, active: Boolean): RuleOwners {
            val all = JSONObject(others ?: "{}")
            return RuleOwners(
                owner,
                BackupRules.read(rules ?: "[]"),
                all.keys().asSequence().associateWith { BackupRules.read(all.getString(it)) },
                active,
            )
        }
    }
}
