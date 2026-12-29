package io.github.jome92.arciva.backup

import io.github.jome92.arciva.text
import org.json.JSONArray
import org.json.JSONObject

/** Which albums of the phone go into which project. */
data class Rule(
    val id: String,
    /** IDs of albums. Null until the user has chosen: then it is the camera. */
    val albums: Set<String>?,
    /** Without one, the photos only go into the library. */
    val project: String?,
    /** The name of the project, in case the app has to create it. */
    val title: String?,
    val mobileData: Boolean,
    /** Files that came to the phone before are left out. In milliseconds. */
    val from: Long?,
) {
    /** Android knows this time only in whole seconds. */
    fun leavesOut(added: Long) = from != null && added / 1_000 < from / 1_000
}

/** The rules of the backup. An album belongs to one of them. */
object BackupRules {
    /** The rule that was made from the settings of older versions. */
    const val FIRST = "first"

    val CAMERA = Rule(FIRST, null, null, null, mobileData = false, from = null)

    private const val COPIES = "copies/"

    /** Without a server, copies of a card stay in the library of the phone, and in the project of their import. */
    fun ofCopies(import: ImportFolder) =
        Rule(COPIES + import.path, emptySet(), import.project, import.title, mobileData = false, from = null)

    private fun Rule.hasCopies(folder: String) =
        id.startsWith(COPIES) && "$folder/".startsWith(id.removePrefix(COPIES) + "/")

    /** A chosen album counts more than the camera that nobody has chosen, and the import of a card more than both. */
    fun of(rules: List<Rule>, albumId: String, isCamera: Boolean, folder: String? = null): Rule? =
        folder?.let { rules.firstOrNull { rule -> rule.hasCopies(it) } }
            ?: rules.firstOrNull { it.albums?.contains(albumId) == true }
            ?: if (isCamera) rules.firstOrNull { it.albums == null } else null

    /** Adds or changes a rule. Its albums leave the others. `camera` are the albums of the camera. */
    fun save(rules: List<Rule>, rule: Rule, camera: Set<String>): List<Rule> {
        val old = rules.firstOrNull { it.id == rule.id }
        // The interface names the albums that it was shown. The camera may have no photos yet.
        val saved = if (old != null && old.albums == null && rule.albums == camera) rule.copy(albums = null) else rule
        val taken = saved.albums ?: camera
        val others = rules.map { other ->
            val albums = other.albums ?: camera
            when {
                other.id == saved.id -> saved
                other.albums == null && saved.albums == null -> other.copy(albums = emptySet())
                albums.none(taken::contains) -> other
                else -> other.copy(albums = albums - taken)
            }
        }
        return if (old == null) others + saved else others
    }

    /** What older versions knew instead of rules. Empty if the user has never chosen anything. */
    fun fromOldSettings(account: String?, albums: Set<String>?, mobileData: Boolean?): List<Rule> =
        if (account == null && albums == null && mobileData == null) {
            emptyList()
        } else {
            listOf(Rule(FIRST, albums, project = null, title = null, mobileData ?: false, from = null))
        }

    fun write(rules: List<Rule>): String = JSONArray(
        rules.map {
            JSONObject().put("id", it.id).put("albums", it.albums?.let { ids -> JSONArray(ids) }).put("project", it.project)
                .put("title", it.title).put("mobileData", it.mobileData).put("from", it.from)
        },
    ).toString()

    fun read(text: String): List<Rule> {
        val all = JSONArray(text)
        return (0 until all.length()).map(all::getJSONObject).map { rule ->
            Rule(
                rule.getString("id"),
                rule.optJSONArray("albums")?.let { ids -> (0 until ids.length()).map(ids::getString).toSet() },
                rule.text("project"),
                rule.text("title"),
                rule.getBoolean("mobileData"),
                if (rule.isNull("from")) null else rule.getLong("from"),
            )
        }
    }
}
