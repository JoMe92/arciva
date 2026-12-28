package io.github.jome92.arciva.download

import org.json.JSONObject

/** A file of the server that the user wants to have on the phone. */
data class Download(
    val id: String,
    /** For its notification, and for the job that keeps it running. */
    val number: Int,
    val origin: String,
    /** With the question, without the origin. */
    val path: String,
    val name: String,
    val type: String?,
    /** Whose login loads it. Null if nobody is logged in, such as for a shared gallery. */
    val account: String?,
    val anyNetwork: Boolean,
    val since: Long,
    /** Where the part is. */
    val place: String? = null,
    val version: String? = null,
    val total: Long? = null,
    /** How often it had to begin anew although a part was there. */
    val restarts: Int = 0,
    /** Everything is there, and only has to become visible, or already is. */
    val isComplete: Boolean = false,
) {
    val url get() = origin + path

    fun toJson(): JSONObject = JSONObject().put("id", id).put("number", number).put("origin", origin).put("path", path)
        .put("name", name).put("type", type).put("account", account).put("anyNetwork", anyNetwork).put("since", since)
        .put("place", place).put("version", version).put("total", total).put("restarts", restarts).put("complete", isComplete)

    companion object {
        fun of(json: JSONObject) = Download(
            json.getString("id"), json.getInt("number"), json.getString("origin"), json.getString("path"), json.getString("name"),
            json.text("type"), json.text("account"), json.getBoolean("anyNetwork"), json.getLong("since"),
            json.text("place"), json.text("version"), if (json.has("total")) json.getLong("total") else null, json.optInt("restarts"), json.optBoolean("complete"),
        )

        private fun JSONObject.text(name: String) = if (has(name)) getString(name) else null
    }
}

/** The downloads that are not over yet. They outlive the app. */
class DownloadList(private val read: () -> String?, private val write: (String) -> Unit) {
    @Synchronized
    fun all(): List<Download> = JSONObject(read() ?: "{}").let { kept -> kept.keys().asSequence().map { Download.of(kept.getJSONObject(it)) }.toList() }

    fun find(id: String) = all().find { it.id == id }

    /** Returns false if there is one with this ID already. The number is the first free one. */
    @Synchronized
    fun add(download: Download): Boolean {
        val all = all()
        if (all.any { it.id == download.id }) return false
        val number = generateSequence(FIRST_NUMBER) { it + 1 }.first { free -> all.none { it.number == free } }
        save(all + download.copy(number = number))
        return true
    }

    /** Null if it is over in the meantime. Then nothing is written. */
    @Synchronized
    fun change(id: String, how: (Download) -> Download): Download? {
        val all = all()
        val changed = how(all.find { it.id == id } ?: return null)
        save(all.map { if (it.id == id) changed else it })
        return changed
    }

    @Synchronized
    fun remove(id: String): Download? {
        val all = all()
        val gone = all.find { it.id == id } ?: return null
        save(all - gone)
        return gone
    }

    private fun save(all: List<Download>) = write(JSONObject().apply { all.forEach { put(it.id, it.toJson()) } }.toString())

    private companion object {
        /** The backup and the card have the ones below. */
        const val FIRST_NUMBER = 100
    }
}
