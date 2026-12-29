package io.github.jome92.arciva.backup

/**
 * The backup of this phone for the account that uses the app: its rules, and what its own log says
 * about the photos. All that the interface hears about files comes from here.
 */
class AccountBackup<out P : GalleryFile>(
    settings: BackupSettings,
    /** Null if nobody is logged in. */
    account: String?,
    val photos: List<P>,
    /** Whether the app may see all photos. Without that, only copies of cards are among them. */
    permitted: Boolean,
    picked: (account: String) -> List<Queued>,
    logs: (account: String) -> BackupMemory,
    isOut: (GalleryFile, String) -> Boolean = { _, _ -> false },
) {
    val seen = settings.seenBy(account)
    private val log = account?.let(logs)
    val entries: Map<String, Entry> = log?.entries().orEmpty()
    val queue = queueOf(settings, photos, if (permitted) seen.rules else emptyList(), account, account?.let(picked).orEmpty(), isOut)
    private val ofRule = queue.files.groupBy(Queued::rule)

    /** How far everything is that this account sends. */
    val all = count(queue.files)

    fun of(rule: Rule) = count(ofRule[rule.id].orEmpty())

    private fun count(files: List<Queued>) =
        if (log == null) BackupCount.of(emptyList(), emptyMap(), NOTHING) else BackupCount.of(files, entries, log)

    fun isGone(project: String) = log?.isGone(project) == true

    /** What the server does not have yet, with the last state. Empty while the backup is off for this account. */
    val missing: List<Pair<Queued, Entry?>>
        get() = if (!seen.enabled) {
            emptyList()
        } else {
            queue.files.map { file -> file to entries[file.key]?.takeIf { it.version == file.version } }
                .filter { (_, entry) -> entry?.state != Entry.DONE }
        }

    /** Photos that the server has. Empty while the backup is off for this account. */
    val backedUp: List<P>
        get() = if (!seen.enabled) {
            emptyList()
        } else {
            photos.filter { photo -> entries[photo.key]?.let { it.state == Entry.DONE && it.version == photo.version } == true }
        }

    companion object {
        private val NOTHING = object : Projects {
            override fun isMade(project: String) = false
            override fun keepMade(project: String) = Unit
            override fun isGone(project: String) = false
            override fun keepGone(project: String) = Unit
        }

        /** `rules` only if they count for this account, and if all photos can be seen. */
        fun queueOf(
            settings: BackupSettings,
            photos: List<GalleryFile>,
            rules: List<Rule>,
            account: String?,
            picked: List<Queued>,
            isOut: (GalleryFile, String) -> Boolean = { _, _ -> false },
        ) = BackupQueue.of(
            photos,
            rules,
            settings.imports.filter { it.account == account },
            account != null && settings.importsMobile(account),
            picked,
            isOut,
        )
    }
}
