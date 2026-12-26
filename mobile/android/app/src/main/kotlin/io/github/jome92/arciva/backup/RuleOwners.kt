package io.github.jome92.arciva.backup

import org.json.JSONObject

/**
 * The rules of everybody who uses the backup on this phone. Several accounts can take turns here,
 * and nobody sees into which projects somebody else puts the photos. An account is written as
 * `<server> <account>`, as in [BackupLog].
 */
data class RuleOwners(
    /** Whose rules came last. Null if an older version has not noted it. */
    val owner: String?,
    val rules: List<Rule>,
    /** Those of all others, until they come back. */
    val others: Map<String, List<Rule>> = emptyMap(),
) {
    /** The rules that this account has made. */
    fun of(account: String): List<Rule> = if (account == owner) rules else others[account].orEmpty()

    /**
     * What this account sees. Whoever has no rules yet is offered the albums of the last ones, but
     * hears nothing of their projects.
     */
    fun shownTo(account: String): List<Rule> = of(account).ifEmpty {
        if (account == owner) emptyList() else rules.map { it.copy(project = null, title = null) }
    }

    /** The rules of this account change. Those of everybody else stay. */
    fun with(account: String, new: List<Rule>): RuleOwners =
        if (account == owner) copy(rules = new) else RuleOwners(account, new, others + listOfNotNull(owner?.let { it to rules }) - account)

    fun writeOthers(): String = JSONObject(others.mapValues { BackupRules.write(it.value) }).toString()

    companion object {
        /** Stands for the account while the app has no server. The rules then belong to the phone. */
        const val PHONE = ""

        fun read(owner: String?, rules: String?, others: String?): RuleOwners {
            val all = JSONObject(others ?: "{}")
            return RuleOwners(
                owner,
                BackupRules.read(rules ?: "[]"),
                all.keys().asSequence().associateWith { BackupRules.read(all.getString(it)) },
            )
        }
    }
}
