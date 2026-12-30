package io.github.jome92.arciva.offline

import io.github.jome92.arciva.Cookies
import io.github.jome92.arciva.data.State
import java.io.File
import java.io.IOException
import java.util.concurrent.CopyOnWriteArrayList
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private const val PHOTO = "3f0c8f0e-0000-4000-8000-000000000001"
private const val PICTURE = "/v1/assets/$PHOTO/thumbs/256?v=abc-1"
private const val DEVELOPED = "/v1/assets/$PHOTO/developed/provia/preview?v=abc-1"
private const val TABLE = "/v1/lookup-tables/content/0a1b"
private const val PROJECT = "/v1/projects/$PHOTO"

class OfflineServerTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val server = MockWebServer()
    private var there = true
    private var status = 200
    private var refusals = 0
    private var helps = false
    private var type = "application/json"
    /** What happens while the server answers. */
    private var meanwhile = {}
    private var user = "me"
    private var text = "first"
    private val asked = CopyOnWriteArrayList<String>()
    private val changes = mutableListOf<Boolean>()
    private var now = 1_000_000L
    private var onStore = {}
    private val written = CopyOnWriteArrayList<String>()
    private val owner = object : Owner {
        override var account: String? = null
        override var ended: String? = null
        override var logouts = 0
        override val lock = Any()
        override fun leave() {
            logouts++
            account = null
            ended = null
        }

        override fun store(account: String): AnswerStore {
            onStore()
            return AnswerStore(folder.root.resolve(account))
        }
    }
    private var isOther = false
    private var crosses = State.FULL
    /** What happens between the look for a kept answer and its use. */
    private var looks = {}
    private val pictures = mutableListOf<Triple<String, Int, Boolean>>()
    private lateinit var offline: OfflineServer

    @Before
    fun start() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.path!!
                asked += path
                // A server without a list of its names would refuse others.
                if (request.getHeader("Sec-Arciva-Client") != "android") return MockResponse().setResponseCode(421)
                if (!there) return MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)
                meanwhile()
                val answer = MockResponse().setResponseCode(status).setHeader("Content-Type", type)
                return when {
                    path == "/auth/me" -> answer.setBody("""{"id": "$user"}""").setHeader("Set-Cookie", "session=2")
                    status != 200 -> answer.setBody("""{"detail": "No."}""")
                    path == TABLE -> {
                        answer.setHeader("Content-Type", "application/octet-stream").setBody(text)
                        answer.setHeader("Cache-Control", "private, immutable")
                    }
                    path == DEVELOPED -> {
                        answer.setHeader("Content-Type", "image/webp").setBody(text)
                        answer.setHeader("Cache-Control", "private, no-cache")
                    }
                    path.startsWith("/v1/assets/$PHOTO/thumbs") -> {
                        answer.setHeader("Content-Type", "image/jpeg").setBody(text)
                        answer.setHeader("Cache-Control", if ("old" in path) "no-cache" else "private, immutable")
                    }
                    else -> answer.setBody("""["$text"]""")
                }
            }
        }
        server.start()
        restart()
    }

    /** As after a new start of the app: only what is on the phone is known. */
    private fun restart() {
        val cookies = object : Cookies {
            override fun read() = "session=1"
            override fun write(header: String) {
                written += header
            }
            override fun refused(): Boolean {
                refusals++
                assertTrue("a logout must wait", Thread.holdsLock(owner.lock))
                if (helps) status = 200
                return helps && refusals == 1
            }
        }
        offline = OfflineServer(server.url("").toString().trimEnd('/'), cookies, owner, { now }, { if (isOther) throw IOException() }, { looks(); crosses }, { path, bytes, isKept -> pictures += Triple(path, bytes, isKept) }) { changes += it }
    }

    @After
    fun stop() = server.shutdown()

    private fun get(path: String) = offline.answer(path)!!.let { it.status to it.content.reader().readText() }

    @Test
    fun `shows the last answers without a connection, and new ones afterwards`() {
        get("/auth/me")
        get("$PROJECT/assets?sort=newest")
        text = "second"
        assertEquals(200 to "[\"second\"]", get("$PROJECT/assets?sort=newest"))

        there = false
        text = "third"
        val answer = offline.answer("$PROJECT/assets?sort=newest")!!
        assertEquals("$now", answer.headers["X-Arciva-Kept"])
        assertEquals("[\"second\"]", answer.content.reader().readText())
        assertFalse(offline.connected)
        // Another question does not wait for the server again.
        val questions = asked.size
        assertEquals("""{"id": "me"}""", get("/auth/me").second)
        assertEquals(questions, asked.size)
        assertEquals(503, get("$PROJECT/assets?sort=name").first)

        there = true
        now += 11_000
        assertEquals(200 to "[\"third\"]", get("$PROJECT/assets?sort=newest"))
        assertEquals(listOf(false, true), changes)
    }

    /** The interface then shows what the phone has itself, so nothing else may look like this. */
    @Test
    fun `says that it has not kept something only without a connection, and only to an account`() {
        val says = { path: String -> offline.answer(path)!!.let { it.status to it.headers["X-Arciva-Not-Kept"] } }
        there = false
        assertEquals("nobody is logged in", 503 to null, says("/v1/projects"))

        there = true
        now += 11_000
        get("/auth/me")
        for (refused in listOf(401, 403, 404, 500, 503)) {
            owner.account = "me"
            status = refused
            assertEquals(refused to null, says("/v1/projects"))
        }
        owner.account = "me"
        status = 200
        get("/v1/projects")
        there = false
        assertEquals("what was kept is no gap", 200 to null, says("/v1/projects"))
        assertEquals(503 to "1", says("/v1/image-hub/assets?mode=all"))
        crosses = State.NONE
        assertEquals(503 to "1", says("/v1/image-hub/projects"))
    }

    @Test
    fun `shows the last answer at once if the interface asks for it`() {
        val list = "/v1/image-hub/assets/compact?mode=all&cursor=100"
        val first = { path: String -> offline.answer(path, keptFirst = true)!!.content.reader().readText() }
        // Nothing is kept yet, so it has to wait.
        assertEquals("""{"id": "me"}""", first("/auth/me"))
        assertEquals("[\"first\"]", first(list))
        text = "second"
        val questions = asked.size
        assertEquals("[\"first\"]", first(list))
        assertEquals(questions, asked.size)
        assertEquals("[\"second\"]", get(list).second)
        assertEquals("[\"second\"]", first(list))

        // Nobody else sees it.
        owner.account = "other"
        text = "third"
        assertEquals("[\"third\"]", first(list))
    }

    @Test
    fun `asks once more after too large cookies are gone`() {
        get("/auth/me")
        status = 431
        assertEquals(431, get("/v1/image-hub/assets/compact?mode=all").first)
        assertEquals(1, refusals)
        refusals = 0
        helps = true
        assertEquals("[\"first\"]", get("/v1/projects").second)
        assertEquals(1, refusals)
    }

    @Test
    fun `another server with the same address gets no question`() {
        get("/auth/me")
        get("/v1/projects")
        asked.clear()
        isOther = true
        assertEquals("[\"first\"]", get("/v1/projects").second)
        assertEquals(503, get(PICTURE).first)
        assertTrue(asked.isEmpty())
        assertFalse(offline.connected)
    }

    @Test
    fun `asks for a picture only once`() {
        get("/auth/me")
        assertEquals("first", get(PICTURE).second)
        text = "second"
        assertEquals("first", get(PICTURE).second)
        assertEquals(1, asked.count { it == PICTURE })
        // The address names an older version, so nobody knows how long this is right.
        val old = PICTURE.replace("abc", "old")
        get(old)
        text = "third"
        assertEquals("third", get(old).second)
    }

    @Test
    fun `nobody sees the photos of somebody else`() {
        get("/auth/me")
        get("/v1/projects")
        // The login has ended.
        status = 401
        assertEquals(401, get("/v1/projects").first)
        assertNull(owner.account)
        there = false
        assertEquals(503, get("/v1/projects").first)
        assertEquals(503, get("/auth/me").first)

        there = true
        status = 200
        user = "other"
        now += 11_000
        get("/auth/me")
        there = false
        assertEquals(503, get("/v1/projects").first)
        now += 11_000
        // The first one comes back.
        there = true
        user = "me"
        get("/auth/me")
        there = false
        assertEquals("[\"first\"]", get("/v1/projects").second)
    }

    @Test
    fun `an answer that comes after the logout is not kept`() {
        get("/auth/me")
        meanwhile = { offline.clear() }
        get("/v1/projects")
        owner.account = "me"
        get(PICTURE)
        owner.account = "me"
        get("/auth/me")
        // A late answer does not log in anybody.
        assertNull(owner.account)
        meanwhile = {}
        owner.account = "me"
        there = false
        assertEquals(503, get("/v1/projects").first)
        assertEquals(503, get(PICTURE).first)
    }

    @Test
    fun `an answer from before a logout sets no account, also if nobody was known before`() {
        val leaves = listOf({ offline.clear() }, { owner.leave() })
        for (leave in leaves) {
            for (code in listOf(200, 401)) {
                status = code
                meanwhile = leave
                written.clear()
                assertEquals(code, get("/auth/me").first)
                assertEquals(listOf(null, null), listOf(owner.account, owner.ended))
                assertEquals(emptyList<String>(), written)
                assertFalse(folder.root.walk().any(File::isFile))
            }
        }
        // The same person is back before the answer comes. It is still one of the login before.
        status = 200
        meanwhile = {
            offline.clear()
            owner.account = "me"
        }
        get("/auth/me")
        assertFalse(folder.root.walk().any(File::isFile))
        status = 401
        get("/v1/projects")
        assertEquals("me", owner.account)

        // Without a logout, the same question says who is there.
        owner.account = null
        status = 200
        meanwhile = {}
        get("/auth/me")
        assertEquals("me", owner.account)
        assertEquals(listOf("session=2"), written)
        assertTrue(folder.root.walk().any(File::isFile))
    }

    @Test
    fun `a logout in a page that was opened again counts for what the old page has asked`() {
        for (known in listOf(null, "me")) {
            for (path in listOf("/auth/me", "/v1/projects", PICTURE)) {
                owner.account = known
                val old = offline
                written.clear()
                meanwhile = {
                    meanwhile = {}
                    restart()
                    offline.clear()
                }
                assertEquals(200, old.answer(path)!!.status)
                assertNull("$known $path", owner.account)
                assertEquals(emptyList<String>(), written)
                assertFalse("$known $path", folder.root.walk().any(File::isFile))
            }
        }
    }

    @Test
    fun `the logout deletes everything, also if the login has ended before`() {
        val isThere = { owner.store("me").find(AnswerStore.Kind.LIST, "/v1/projects") != null }
        get("/auth/me")
        get("/v1/projects")
        status = 401
        get("/v1/projects")
        assertNull(owner.account)
        // The same user may log in again.
        assertTrue(isThere())
        offline.clear()
        assertFalse(isThere())
        status = 200
        get("/auth/me")
        get("/v1/projects")
        assertTrue(isThere())
        offline.clear()
        assertFalse(isThere())
        assertNull(owner.account)
    }

    @Test
    fun `a late answer has no effect on who has logged in since`() {
        get("/auth/me")
        meanwhile = { owner.account = "other" }
        get("/v1/projects")
        owner.account = "me"
        offline.load(PICTURE)
        assertNull(owner.store("other").find(AnswerStore.Kind.PICTURE, PICTURE))
        owner.account = "me"
        get("/auth/me")
        assertEquals("other", owner.account)
        owner.account = "me"
        status = 401
        get("/v1/projects")
        assertEquals("other", owner.account)
        meanwhile = {}
        there = false
        assertEquals(503, get("/v1/projects").first)
        assertEquals(503, get("/auth/me").first)
    }

    @Test
    fun `asks for a developed photo each time, and keeps the last one`() {
        get("/auth/me")
        assertEquals("first", get(DEVELOPED).second)
        text = "second"
        assertEquals("second", get(DEVELOPED).second)
        there = false
        val answer = offline.answer(DEVELOPED)!!
        assertEquals("second", answer.content.reader().readText())
        // Otherwise the WebView would not ask for a newer one.
        assertEquals("no-store", answer.headers["Cache-Control"])
        assertEquals("second", get(DEVELOPED).second)
    }

    @Test
    fun `keeps the lookup tables of edits`() {
        get("/auth/me")
        assertTrue(offline.load(TABLE))
        there = false
        assertEquals("first", get(TABLE).second)
    }

    @Test
    fun `a proxy without its server counts as no connection`() {
        get("/auth/me")
        get("/v1/projects")
        status = 502
        type = "text/html"
        assertEquals("[\"first\"]", get("/v1/projects").second)
        assertFalse(offline.connected)
        now += 11_000
        assertEquals(503, get("/v1/looks").first)
        assertEquals(listOf(false), changes)

        status = 200
        type = "application/json"
        now += 11_000
        get("/v1/looks")
        assertEquals(listOf(false, true), changes)
    }

    /** An exception here would end the app, as it happens in a question of the WebView. */
    @Test
    fun `an answer that is deleted at this moment is not there`() {
        val questions = listOf("/v1/projects", DEVELOPED)
        val keepAll = {
            looks = {}
            get("/auth/me")
            questions.forEach(::get)
        }
        keepAll()
        // Somebody logs out while the server says that it is busy.
        status = 503
        for (path in questions) {
            meanwhile = { offline.clear() }
            assertEquals(path, 503 to """{"detail": "No."}""", get(path))
            meanwhile = {}
            status = 200
            keepAll()
            status = 503
        }
        // Or while the answer of before is looked up, because nothing may be asked.
        crosses = State.NONE
        for (path in questions) {
            looks = { offline.clear() }
            assertEquals(path, 503, get(path).first)
            crosses = State.FULL
            status = 200
            keepAll()
            crosses = State.NONE
        }
    }

    @Test
    fun `a picture that makes place at this moment is not there`() {
        get("/auth/me")
        get(DEVELOPED)
        crosses = State.NONE
        assertEquals(200, get(DEVELOPED).first)
        looks = { owner.store("me").trim(0) }
        assertEquals(503, get(DEVELOPED).first)
    }

    @Test
    fun `an end of the app in the middle of a logout leaves nothing to see`() {
        get("/auth/me")
        get("/v1/projects")
        get(PICTURE)
        val ends = { place: File ->
            place.resolve("list").deleteRecursively()
            throw IOException("The app ends here.")
        }
        owner.leave()
        assertThrows(IOException::class.java) { owner.store("me").clear(ends) }
        restart()
        there = false
        for (account in listOf(null, "other", "me")) {
            owner.account = account
            for (path in listOf("/auth/me", "/v1/projects", PICTURE)) assertEquals("$account $path", 503, get(path).first)
        }
        // The next start deletes the rest.
        assertTrue(folder.root.walk().any(File::isFile))
        folder.root.putAway { true }.forEach { it.deleteRecursively() }
        assertFalse(folder.root.walk().any(File::isFile))
    }

    @Test
    fun `a logout removes the account before it deletes anything`() {
        for (isEnded in listOf(false, true)) {
            onStore = {}
            get("/auth/me")
            get("/v1/projects")
            if (isEnded) {
                owner.ended = "me"
                owner.account = null
            }
            var here: List<String?>? = null
            onStore = {
                here = listOf(owner.account, owner.ended)
                assertTrue(folder.root.resolve("me/list").walk().any(File::isFile))
            }
            offline.clear()
            assertEquals(listOf(null, null), here)
            assertFalse(folder.root.resolve("me").exists())
        }
    }

    @Test
    fun `after the account has left, a start without a connection shows the login`() {
        get("/auth/me")
        // The app ends before anything is deleted.
        owner.leave()
        restart()
        there = false
        assertEquals(503, get("/auth/me").first)
        assertEquals(503, offline.answer("/auth/me", keptFirst = true)!!.status)
    }

    @Test
    fun `a login that has ended keeps everything for its account, also after a new start`() {
        get("/auth/me")
        get("/v1/projects")
        status = 401
        get("/v1/looks")
        assertNull(owner.account)
        assertEquals("me", owner.ended)
        restart()
        there = false
        owner.account = "other"
        assertEquals(503, get("/v1/projects").first)
        owner.account = "me"
        assertEquals("[\"first\"]", get("/v1/projects").second)
        // A logout deletes it, also if the login has ended before.
        owner.account = null
        restart()
        offline.clear()
        owner.account = "me"
        assertEquals(503, get("/v1/projects").first)
    }

    @Test
    fun `at the start, only what belongs to a known account stays`() {
        for (name in listOf("me", "ended", "other")) owner.store(name).keep(AnswerStore.Kind.LIST, "/v1/projects", "application/json", ByteArray(3))
        folder.root.putAway { it.name in setOf("me", "ended") }.forEach { it.deleteRecursively() }
        assertEquals(setOf("me", "ended"), folder.root.list()!!.toSet())
        assertNotNull(owner.store("me").find(AnswerStore.Kind.LIST, "/v1/projects"))
    }

    @Test
    fun `a server that cannot answer a question is still there`() {
        get("/auth/me")
        get("/v1/projects")
        status = 503
        assertEquals("[\"first\"]", get("/v1/projects").second)
        assertEquals(503 to """{"detail": "No."}""", get("/v1/looks"))
        assertTrue(offline.connected)
        assertTrue(changes.isEmpty())
    }

    @Test
    fun `loads a picture again if only a part of it was kept`() {
        get("/auth/me")
        get(PICTURE)
        val file = folder.root.resolve("me").walk().first { it.isFile && PICTURE in it.readText() }
        file.writeBytes(file.readBytes().dropLast(1).toByteArray())
        text = "second"
        assertEquals("second", get(PICTURE).second)
        there = false
        assertEquals("second", get(PICTURE).second)
    }

    @Test
    fun `leaves the last space on the phone to other things`() {
        val store = AnswerStore(folder.root.resolve("me"), leastSpace = Long.MAX_VALUE)
        store.keep(AnswerStore.Kind.LIST, "/v1/projects", "application/json", ByteArray(10))
        assertNotNull(store.find(AnswerStore.Kind.LIST, "/v1/projects"))
        assertThrows(IOException::class.java) {
            store.keep(AnswerStore.Kind.PICTURE, PICTURE, "image/jpeg", ByteArray(10))
        }
        assertNull(store.find(AnswerStore.Kind.PICTURE, PICTURE))
    }

    @Test
    fun `brings kept lists of a project up to date`() {
        get("/auth/me")
        get("$PROJECT/assets?sort=newest")
        get("/v1/projects")
        asked.clear()
        text = "second"
        offline.refresh("$PROJECT/assets")
        assertEquals(listOf("$PROJECT/assets?sort=newest"), asked)
        there = false
        assertEquals("[\"second\"]", get("$PROJECT/assets?sort=newest").second)
    }

    @Test
    fun `says what can be shown without a connection`() {
        get("/auth/me")
        get(PICTURE)
        get("$PROJECT/assets?sort=newest")
        there = false
        for (path in listOf(PICTURE, "$PROJECT/assets?sort=newest")) assertTrue(path, offline.has(path))
        for (path in listOf(DEVELOPED, "$PICTURE-2", "$PROJECT/assets?sort=oldest", "/v1/assets/$PHOTO/video"))
            assertFalse(path, offline.has(path))
        // Somebody else does not learn what the first one has seen.
        owner.account = "other"
        assertFalse(offline.has(PICTURE))
        owner.account = null
        assertFalse(offline.has(PICTURE))
    }

    @Test
    fun `leaves everything else to the WebView`() {
        for (path in listOf(
            "/v1/image-hub/changes?since=1",
            "$PROJECT/assets/changes",
            "/v1/export-jobs/$PHOTO",
            "/v1/assets/$PHOTO/video",
            "/v1/assets/$PHOTO/preview",
            "/v1/image-hub/originals.zip",
        )) assertNull(path, offline.answer(path))
        for (path in listOf("$PROJECT", "/v1/image-hub/assets?limit=9&cursor=2", "/v1/assets/$PHOTO?project_id=$PHOTO"))
            assertNotNull(path, OfflineServer.kindOf(path))
        for (path in listOf("/v1/assets/$PHOTO/edit-images/0a1b", "/v1/assets/$PHOTO/edit-images/0a1b?v=0a1b", DEVELOPED))
            assertEquals(path, AnswerStore.Kind.PICTURE, OfflineServer.kindOf(path))
    }

    @Test
    fun `makes place, but not with projects that are kept`() {
        val store = AnswerStore(folder.root.resolve("me"))
        val paths = (1..4).map { "/p/$it" }
        paths.forEach { store.keep(AnswerStore.Kind.PICTURE, it, "image/jpeg", ByteArray(1_000)) }
        store.setKept("one", listOf(paths[0], "/p/9"))
        assertEquals(2 to 1, store.keptPictures("one"))
        store.trim(2_200)
        assertNotNull(store.find(AnswerStore.Kind.PICTURE, paths[0]))
        assertEquals(2, paths.count { store.find(AnswerStore.Kind.PICTURE, it) != null })
        assertFalse(store.isKeptSmall("one"))
        store.setKept("one", listOf(paths[0], "/p/9"), small = true)
        assertTrue(store.isKeptSmall("one"))
        assertEquals(2 to 1, store.keptPictures("one"))
        store.setKept("one", null)
        assertTrue(store.keptProjects().isEmpty())
        store.trim(0)
        assertEquals(0, paths.count { store.find(AnswerStore.Kind.PICTURE, it) != null })
    }

    @Test
    fun `saving lets lists through and holds pictures back`() {
        get("/auth/me")
        type = "image/jpeg"
        assertEquals(200, get(PICTURE).first)
        get(DEVELOPED)
        crosses = State.SAVING
        text = "second"
        asked.clear()
        assertEquals(200 to "first", get(PICTURE))
        // There may be a newer one, and that is no reason to spend data.
        assertEquals(200 to "first", get(DEVELOPED))
        val other = PICTURE.replace("256", "512")
        assertEquals(503, get(other).first)
        assertEquals(emptyList<String>(), asked)
        assertEquals("""["second"]""", get(PROJECT).second)
        assertTrue(offline.connected)

        assertFalse(offline.load(other))
        assertFalse(offline.has(other))
        assertTrue(offline.load(other, asked = true))
        assertTrue(offline.has(other))
        assertEquals(200 to "second", get(other))
    }

    @Test
    fun `without permission for mobile data nothing leaves the phone`() {
        get("/auth/me")
        get(PROJECT)
        crosses = State.NONE
        asked.clear()
        assertEquals("""["first"]""", get(PROJECT).second)
        assertEquals(503, get(PICTURE).first)
        assertFalse(offline.load(PICTURE, asked = true))
        offline.refresh(PROJECT)
        assertEquals(emptyList<String>(), asked)
    }

    @Test
    fun `without a network it is gone until the server has answered again`() {
        get("/auth/me")
        asked.clear()
        crosses = State.NONE
        offline.networkIsGone()
        assertFalse(offline.connected)
        offline.lookAgain()
        assertEquals(emptyList<String>(), asked)

        // There is a network again, but not the server.
        crosses = State.FULL
        there = false
        offline.lookAgain()
        assertFalse(offline.connected)
        there = true
        // Nobody asks all the time.
        offline.lookAgain()
        assertFalse(offline.connected)
        assertEquals(emptyList<Boolean>(), changes)

        // The next network counts at once.
        offline.networkIsGone()
        offline.lookAgain()
        assertTrue(offline.connected)
        assertEquals(listOf(true), changes)
        asked.clear()
        offline.lookAgain()
        assertEquals(emptyList<String>(), asked)
    }

    @Test
    fun `says which pictures came and what they cost`() {
        get("/auth/me")
        get(PICTURE)
        get(PICTURE)
        // The address names a newer version than what came, so it is not kept, but it was paid for.
        get("/v1/assets/$PHOTO/thumbs/old?v=abc-1")
        assertEquals(listOf(Triple(PICTURE, 5, true), Triple("/v1/assets/$PHOTO/thumbs/old?v=abc-1", 5, false)), pictures)
    }

    @Test
    fun `knows the photos that have a picture here`() {
        val store = AnswerStore(folder.root.resolve("me"))
        fun keep(path: String) = store.keep(AnswerStore.Kind.PICTURE, path, "image/jpeg", ByteArray(1_000))
        keep(PICTURE)
        // Only the smallest one counts, as a tile asks for that.
        keep("/v1/assets/${PHOTO.replace('1', '2')}/derivatives/thumb_1024?v=abc-1")
        assertEquals(setOf(PHOTO), store.photos())
        val other = PHOTO.replace('1', '3')
        keep("/v1/assets/$other/thumbs/256?v=abc-1")
        assertEquals(setOf(PHOTO, other), AnswerStore(folder.root.resolve("me")).photos())
        store.trim(0)
        assertEquals(emptySet<String>(), store.photos())
    }
}
