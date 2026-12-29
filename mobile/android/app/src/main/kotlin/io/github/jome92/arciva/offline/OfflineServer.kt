package io.github.jome92.arciva.offline

import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Cookies
import io.github.jome92.arciva.data.State
import io.github.jome92.arciva.sayWhoAsks
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicLong
import org.json.JSONException
import org.json.JSONObject

/** Whose answers are kept. Null if nobody is logged in, and then nothing is shown or kept. */
interface Owner {
    var account: String?

    /** The account whose login has ended on the server, until somebody logs in or out here. */
    var ended: String?

    /** How often somebody has left since the app has started, through whichever page. */
    val logouts: Int

    /**
     * So that nothing is written after a logout. It is the same for all who may still wait for an
     * answer: a page that was opened again has a new `OfflineServer`, and the old one goes on.
     */
    val lock: Any

    /** Nobody is here any more. It counts at once, also if the app ends right after it. */
    fun leave()

    /** The place for the answers that this account got. */
    fun store(account: String): AnswerStore
}

/**
 * Answers the questions of the interface, if possible from the server, otherwise with what the
 * server answered last. Pictures never change under the same address, so they are asked for once.
 */
class OfflineServer(
    private val origin: String,
    private val cookies: Cookies,
    private val owner: Owner,
    private val clock: () -> Long = System::currentTimeMillis,
    /** Before each question. Throws if another server has the address, which gets no login. */
    private val checkServer: () -> Unit = {},
    /** What may cross the network at the moment. */
    private val mayCross: () -> State = { State.FULL },
    /** A picture has come from the server, with its size. `isKept` if it is on this phone now. */
    private val onPicture: (path: String, bytes: Int, isKept: Boolean) -> Unit = { _, _, _ -> },
    /** The connection is gone, or it is back. */
    private val onChange: (connected: Boolean) -> Unit = {},
) {
    class Answer(val status: Int, val type: String, val headers: Map<String, String>, val content: InputStream)

    @Volatile
    var connected = true
        private set

    /** Until then, nobody waits for a server that has just not answered. */
    private val nextTry = AtomicLong(0)

    /**
     * Who asks. Before and after a logout, nobody may be known, so the account alone does not say
     * whether the question is older than it. `logouts` is read first, so that it is never too new.
     */
    private class Asker(val logouts: Int, val account: String?)

    private fun asker() = Asker(owner.logouts, owner.account)

    /**
     * Null if this question is not for here: then the WebView asks the server itself. With
     * `keptFirst`, nobody waits for the server if there is an older answer. The interface asks
     * again for the present one.
     */
    fun answer(path: String, keptFirst: Boolean = false): Answer? = when (kindOf(path)) {
        AnswerStore.Kind.PICTURE -> picture(path)
        AnswerStore.Kind.LIST -> list(path, keptFirst)
        null -> null
    }

    private fun picture(path: String): Answer {
        val asker = asker()
        val stored = asker.account?.let(owner::store)?.find(AnswerStore.Kind.PICTURE, path)
        if (stored != null && !DEVELOPED.matches(path)) answer(stored, FOREVER)?.let { return it }
        if (mayCross() != State.FULL || !mayTry()) return stored?.let { answer(it, NEVER) } ?: unavailable(asker)
        return try {
            val got = ask(path, asker, quick = stored != null)
            if (got.status == 200) keep(AnswerStore.Kind.PICTURE, path, got, asker)
            if (got.status in GATEWAY && stored != null) answer(stored, NEVER)?.let { return it }
            got.answer(if (got.status == 200 && got.fixed) FOREVER else NEVER)
        } catch (_: IOException) {
            lost()
            stored?.let { answer(it, NEVER) } ?: unavailable(asker)
        }
    }

    private fun list(path: String, keptFirst: Boolean): Answer {
        val asker = asker()
        val stored = asker.account?.let(owner::store)?.find(AnswerStore.Kind.LIST, path)
        if (keptFirst && stored != null) answer(stored, NEVER)?.let { return it }
        if (mayCross() == State.NONE || !mayTry()) return stored?.let { answer(it, NEVER) } ?: unavailable(asker)
        return try {
            val got = ask(path, asker, quick = stored != null)
            if (got.status == 200) {
                keep(AnswerStore.Kind.LIST, path, got, if (path == ME) learnOwner(got, asker) else asker)
            }
            // The server is there, but cannot answer this at the moment.
            stored?.takeIf { got.status in GATEWAY }?.let { answer(it, NEVER) } ?: got.answer(NEVER)
        } catch (_: IOException) {
            lost()
            stored?.let { answer(it, NEVER) } ?: unavailable(asker)
        }
    }

    /** Asks whether the server is back, unless somebody has just done so. */
    fun lookAgain() {
        if (!connected) list(ME, keptFirst = false).content.close()
    }

    /** Whether there is an answer to this without the server. */
    fun has(path: String): Boolean {
        val kind = kindOf(path) ?: return false
        return owner.account?.let(owner::store)?.has(kind, path) == true
    }

    /** Brings the lists of a project up to date, after something was changed in it. */
    fun refresh(prefix: String) {
        val store = owner.account?.let(owner::store) ?: return
        for (path in store.lists().filter { it == prefix || it.startsWith("$prefix/") || it.startsWith("$prefix?") }) {
            if (!connected || mayCross() == State.NONE) return
            load(path)
        }
    }

    /**
     * Returns whether the answer is kept now. `asked` says that the user wants this picture, whatever
     * it costs.
     */
    fun load(path: String, asked: Boolean = false): Boolean {
        val kind = kindOf(path) ?: return false
        val asker = asker()
        val account = asker.account ?: return false
        if (kind == AnswerStore.Kind.PICTURE && owner.store(account).find(kind, path) != null) return true
        val crosses = mayCross()
        if (crosses == State.NONE || (kind == AnswerStore.Kind.PICTURE && crosses == State.SAVING && !asked)) return false
        val got = ask(path, asker, quick = false)
        return got.status == 200 && keep(kind, path, got, asker)
    }

    /**
     * Somebody has logged out. Nothing stays here, also not what is still on its way. The account
     * goes first: if the app ends in the middle of it, the next start shows the login.
     */
    fun clear() {
        synchronized(owner.lock) {
            val left = owner.account ?: owner.ended
            owner.leave()
            left?.let { owner.store(it).clear() }
        }
    }

    private fun mayTry(): Boolean {
        if (connected) return true
        val next = nextTry.get()
        // One question tries it again, and the others do not wait for it.
        return clock() >= next && nextTry.compareAndSet(next, clock() + PAUSE)
    }

    /**
     * Without any network, nobody asks the server, so nobody would notice. Once there is one again,
     * the next question goes out at once, and only its answer says that the server is back.
     */
    fun networkIsGone() {
        nextTry.set(0)
        connected = false
    }

    private fun lost() {
        nextTry.set(clock() + PAUSE)
        if (connected) {
            connected = false
            onChange(false)
        }
    }

    private class Got(val status: Int, val type: String, val fixed: Boolean, val content: ByteArray) {
        fun answer(caching: String) = Answer(status, type, mapOf("Cache-Control" to caching), ByteArrayInputStream(content))
    }

    /** Somebody else may be logged in when the answer comes. */
    @Throws(IOException::class)
    private fun ask(path: String, asker: Asker, quick: Boolean): Got {
        checkServer()
        val connection = URL(origin + path).openConnection() as HttpURLConnection
        connection.sayWhoAsks()
        try {
            connection.connectTimeout = if (quick) 4_000 else 15_000
            // The server needs a while to develop a RAW photo.
            connection.readTimeout = if (quick && !DEVELOPED.matches(path)) 20_000 else 60_000
            connection.instanceFollowRedirects = false
            cookies.read()?.let { connection.setRequestProperty("Cookie", it) }
            val status = connection.responseCode
            // It reads the login and sets it again. Nobody may log out and in between the two.
            val isWorthATry = status == ArcivaApi.TOO_LARGE &&
                synchronized(owner.lock) { owner.logouts == asker.logouts && cookies.refused() }
            if (isWorthATry) return ask(path, asker, quick)
            // After a logout, this would bring back the old login, or replace a new one.
            synchronized(owner.lock) {
                if (owner.logouts == asker.logouts) {
                    connection.headerFields.filterKeys { it.equals("Set-Cookie", ignoreCase = true) }
                        .values.flatten().forEach(cookies::write)
                }
            }
            // The login page of a hotel, for example. It is not the server.
            if (status in 300..399) throw IOException("This was no answer of Arciva.")
            val type = connection.contentType ?: "application/octet-stream"
            // Arciva says what is wrong in JSON. Everything else comes from a proxy whose server is not there.
            if (status in GATEWAY && !type.startsWith(JSON)) throw IOException("The proxy does not reach Arciva.")
            val stream = if (status >= 400) connection.errorStream else connection.inputStream
            val content = stream?.use(InputStream::readBytes) ?: ByteArray(0)
            if (status == 401 && asker.account != null) {
                ifStillThere(asker) {
                    owner.ended = asker.account
                    owner.account = null
                }
            }
            if (!connected) {
                connected = true
                onChange(true)
            }
            val fixed = connection.getHeaderField("Cache-Control")?.contains("immutable") == true
            return Got(status, type, fixed, content)
        } finally {
            // Without `disconnect`, the connection is used for the next question as well.
            connection.errorStream?.close()
        }
    }

    /** A late answer says nothing about somebody who has logged in or out since the question. */
    private inline fun ifStillThere(asker: Asker, action: () -> Unit) {
        synchronized(owner.lock) {
            if (owner.logouts == asker.logouts && owner.account == asker.account) action()
        }
    }

    /** Returns whose answer this is. */
    private fun learnOwner(got: Got, asker: Asker): Asker {
        val id = try {
            JSONObject(String(got.content)).getString("id")
        } catch (_: JSONException) {
            null
        }
        ifStillThere(asker) { owner.account = id }
        return Asker(asker.logouts, id)
    }

    /** Returns whether it is on the phone now. */
    private fun keep(kind: AnswerStore.Kind, path: String, got: Got, asker: Asker): Boolean {
        val isKept = write(kind, path, got, asker)
        if (kind == AnswerStore.Kind.PICTURE) onPicture(path, got.content.size, isKept)
        return isKept
    }

    private fun write(kind: AnswerStore.Kind, path: String, got: Got, asker: Asker): Boolean {
        val expected = when (kind) {
            AnswerStore.Kind.LIST -> got.type.startsWith(JSON)
            // Otherwise the address names an older version than what came.
            AnswerStore.Kind.PICTURE ->
                if (TABLE.matches(path)) got.fixed
                else got.type.startsWith("image/") && (got.fixed || DEVELOPED.matches(path))
        }
        val account = asker.account
        if (account == null || !expected) return false
        var isKept = false
        try {
            ifStillThere(asker) {
                owner.store(account).keep(kind, path, got.type, got.content, clock())
                isKept = true
            }
        } catch (_: IOException) {
            // The phone is full. With a connection, everything still works.
        }
        return isKept
    }

    /** Null if it was deleted since it was found: by a logout, or to make place. */
    private fun answer(stored: StoredAnswer, caching: String): Answer? = try {
        Answer(200, stored.type, mapOf("Cache-Control" to caching, KEPT to stored.savedAt.toString()), stored.open())
    } catch (_: IOException) {
        null
    }

    /**
     * The interface may show what the phone has itself instead, but only to somebody who is logged in
     * and only for this reason. So no answer of the server says it.
     */
    private fun unavailable(asker: Asker) = Answer(
        503,
        "application/json",
        mapOf("Cache-Control" to NEVER) + if (asker.account == null) emptyMap() else mapOf(NOT_KEPT to "1"),
        """{"detail": "There is no connection to the server, and this phone has not kept this."}""".byteInputStream(),
    )

    companion object {
        /** In an answer: when it was kept. In a question, `first` asks for a kept answer at once. */
        const val KEPT = "X-Arciva-Kept"

        /** There is no connection, and this was not kept. */
        const val NOT_KEPT = "X-Arciva-Not-Kept"

        private const val ME = "/auth/me"
        private const val PAUSE = 10_000L
        private const val FOREVER = "private, max-age=31536000, immutable"
        private const val NEVER = "no-store"
        private const val JSON = "application/json"
        private val GATEWAY = setOf(502, 503, 504)

        private const val ID = "[0-9a-f-]{36}"

        /**
         * RAW photos with a camera profile. Their address has the version of the photo, but not
         * how the server develops it. So it is asked first, and the kept one is for times without it.
         */
        private val DEVELOPED = Regex("/v1/assets/$ID/developed/[\\w.-]+/\\w+\\?(.*&)?v=.+")

        /** Not a picture, but as fixed as one, and the edits of photos need it. */
        private val TABLE = Regex("/v1/lookup-tables/content/\\w+")

        /** Their address has the version of the picture. */
        private val PICTURES = listOf(
            Regex("/v1/assets/$ID/(thumbs|derivatives)/\\w+\\?(.*&)?v=.+"),
            DEVELOPED,
            Regex("/v1/assets/$ID/preview\\?(.*&)?v=.+"),
            Regex("/v1/assets/$ID/edit-images/\\w+(\\?v=\\w+)?"),
            TABLE,
        )

        /** What the interface needs to show photos and projects. All others need the server. */
        private val LISTS = Regex(
            "/auth/me" +
                "|/v1/projects(/$ID(/assets(/order)?)?)?" +
                "|/v1/assets/$ID(/projects|/profiles)?" +
                "|/v1/image-hub/(assets(/compact)?|projects|dates|folders|facets)" +
                "|/v1/settings/(image-hub|pairs)|/v1/looks|/v1/layer-presets" +
                "|/v1/smart-albums|/v1/subjects" +
                "|/v1/creations(/$ID)?",
        )

        fun kindOf(path: String): AnswerStore.Kind? = when {
            PICTURES.any { it.matches(path) } -> AnswerStore.Kind.PICTURE
            LISTS.matches(path.substringBefore('?')) -> AnswerStore.Kind.LIST
            else -> null
        }
    }
}
