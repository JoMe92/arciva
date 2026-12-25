package io.github.jome92.arciva.offline

import io.github.jome92.arciva.Cookies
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
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private const val PHOTO = "3f0c8f0e-0000-4000-8000-000000000001"
private const val PICTURE = "/v1/assets/$PHOTO/thumbs/256?v=abc-1"
private const val PROJECT = "/v1/projects/$PHOTO"

class OfflineServerTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val server = MockWebServer()
    private var there = true
    private var status = 200
    private var user = "me"
    private var text = "first"
    private val asked = CopyOnWriteArrayList<String>()
    private val changes = mutableListOf<Boolean>()
    private var now = 1_000_000L
    private val owner = object : Owner {
        override var account: String? = null
        override fun store(account: String) = AnswerStore(folder.root.resolve(account))
    }
    private var isOther = false
    private lateinit var offline: OfflineServer

    @Before
    fun start() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.path!!
                asked += path
                if (!there) return MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)
                val answer = MockResponse().setResponseCode(status).setHeader("Content-Type", "application/json")
                return when {
                    path == "/auth/me" -> answer.setBody("""{"id": "$user"}""")
                    path.startsWith("/v1/assets/$PHOTO/thumbs") -> {
                        answer.setHeader("Content-Type", "image/jpeg").setBody(text)
                        answer.setHeader("Cache-Control", if ("old" in path) "no-cache" else "private, immutable")
                    }
                    else -> answer.setBody("""["$text"]""")
                }
            }
        }
        server.start()
        val cookies = object : Cookies {
            override fun read() = "session=1"
            override fun write(header: String) = Unit
        }
        offline = OfflineServer(server.url("").toString().trimEnd('/'), cookies, owner, { now }, { if (isOther) throw IOException() }) { changes += it }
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
    fun `a proxy without its server counts as no connection`() {
        get("/auth/me")
        get("/v1/projects")
        status = 502
        assertEquals("[\"first\"]", get("/v1/projects").second)
        assertEquals(502, get("/v1/looks").first)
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
        store.setKept("one", null)
        assertTrue(store.keptProjects().isEmpty())
        store.trim(0)
        assertEquals(0, paths.count { store.find(AnswerStore.Kind.PICTURE, it) != null })
    }
}
