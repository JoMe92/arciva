package io.github.jome92.arciva.data

/**
 * How much a question to the server costs. Each part of the interface asks the user before something
 * large. This is for a part that forgets it: without a permission, the app does not let it out.
 *
 * `backend/tests/fixtures/file_addresses.json` names all addresses with files. Tests of the server
 * and of this class read it, so that nobody adds one without deciding what it costs.
 */
enum class Weight {
    /** Lists, changes, and pictures that [io.github.jome92.arciva.offline.OfflineServer] looks after. */
    SMALL,

    /** A piece of the original that the interface asks for by itself. As a picture. */
    PART,

    /** Originals, films, exports, models and everything that is sent as a file. */
    LARGE,
    ;

    companion object {
        private const val ID = "[^/]+"
        private val LARGE_ANSWERS = Regex(
            "/v1/(assets/$ID/video|edit-models/$ID|export-jobs/$ID/download|image-hub/originals\\.zip" +
                "|projects/$ID/backup\\.zip|sounds/$ID/file|window-folders/download)",
        )
        private val UPLOAD = Regex("/v1/uploads/$ID")
        private val SENT_FILES = Regex("/v1/(agent/pictures|lookup-tables|moves/catalogs|projects/backups|sounds)")
        private val PARTS = Regex("/v1/assets/$ID/region")

        /** `path` is without the part after the question mark. */
        fun of(method: String, path: String): Weight = when {
            method == "GET" && LARGE_ANSWERS.matches(path) -> LARGE
            method == "PUT" && UPLOAD.matches(path) -> LARGE
            method == "POST" && SENT_FILES.matches(path) -> LARGE
            method == "POST" && PARTS.matches(path) -> PART
            else -> SMALL
        }
    }
}

/** What the user has allowed for single actions: a film, a download, an import. Each ends with its action. */
class Permits {
    private class Permit(val paths: List<String>, val once: Boolean) {
        fun covers(path: String) = paths.any { if (it.endsWith("/")) path.startsWith(it) else path == it }
    }

    private val open = LinkedHashMap<String, Permit>()
    private var last = 0

    /** An address, or with `/` at the end everything below it. Returns the name for `end`. With
     *  `once`, it ends with the first `take`. */
    @Synchronized
    fun add(paths: List<String>, once: Boolean = false): String {
        val name = (++last).toString()
        open[name] = Permit(paths, once)
        return name
    }

    @Synchronized
    fun end(name: String?) {
        open.remove(name)
    }

    /** Nobody is there any more who would end them. */
    @Synchronized
    fun endAll() = open.clear()

    @Synchronized
    fun covers(path: String) = open.values.any { it.covers(path) }

    /** For a download, which goes on without the page. */
    @Synchronized
    fun take(path: String): Boolean {
        val name = open.entries.find { it.value.once && it.value.covers(path) }?.key ?: return false
        open.remove(name)
        return true
    }
}
