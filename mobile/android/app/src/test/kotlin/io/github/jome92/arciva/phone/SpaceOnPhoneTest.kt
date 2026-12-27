package io.github.jome92.arciva.phone

import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Cookies
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class SpaceOnPhoneTest {
    private val server = MockWebServer()
    private val states = mutableMapOf<String, String>()
    private var questions = 0
    private val read = mutableListOf<String>()

    @Before
    fun start() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                questions++
                if (states.isEmpty()) return MockResponse().setResponseCode(401).setBody("{}")
                val sums = JSONObject(request.body.readUtf8()).getJSONArray("checksums")
                val files = (0 until sums.length()).map(sums::getString)
                    .map { JSONObject().put("sha256", it).put("state", states[it] ?: "present").put("asset_id", it) }
                return MockResponse().setBody(JSONObject().put("files", JSONArray(files)).toString())
            }
        }
        server.start()
    }

    @After
    fun stop() = server.shutdown()

    /** Photos whose file was written once more, or cannot be opened. */
    private val written = mutableSetOf<String>()
    private val closed = mutableSetOf<String>()

    private fun space(): SpaceOnPhone<String> {
        val cookies = object : Cookies {
            override fun read(): String? = null
            override fun write(header: String) = Unit
        }
        val api = ArcivaApi(server.url("").toString().trimEnd('/'), cookies)
        return SpaceOnPhone(
            api, { it.takeIf { it != "changed" } }, { photo, _, assetId -> photo == "edited" || assetId == "rated" },
            { photo, _ ->
                read += photo
                photo != "replaced"
            },
            { photo -> if (photo in closed) null else photo in written },
        )
    }

    @Test
    fun `only what the server has at this moment can go`() {
        states += mapOf("trash" to "trashed", "gone" to "deleted", "lost" to "new")
        val found = space().find(listOf("a", "trash", "gone", "lost", "changed", "b"), 10)
        assertEquals(listOf("a", "b"), found.safe)
        assertEquals(4, found.kept)
        assertFalse(found.more)
    }

    @Test
    fun `a photo stays while its changes wait`() {
        states += mapOf("edited" to "present", "trash" to "trashed")
        // The second one was linked on the server, and only the server knows its ID.
        val found = space().find(listOf("a", "edited", "rated", "trash"), 10)
        assertEquals(listOf("a"), found.safe)
        assertEquals(2, found.withChanges)
        assertEquals(1, found.kept)
    }

    @Test
    fun `what the user has deleted goes as well if they want it`() {
        states += mapOf("old" to "present", "trash" to "trashed", "gone" to "deleted", "edited" to "deleted", "lost" to "new")
        val photos = listOf("old", "young", "trash", "gone", "edited", "lost", "changed")
        val isOld = { photo: String -> photo != "young" }

        val both = space().find(photos, 10, deletedToo = true, isOld)
        assertEquals(listOf("old", "gone"), both.safe)
        assertEquals(setOf("gone"), both.lastCopies)
        assertEquals(1, both.inTrash)
        assertEquals(1, both.withChanges)
        assertEquals(2, both.kept)

        // Of every age, also without those that the server has.
        val only = space().find(photos, 10, deletedToo = true) { false }
        assertEquals(listOf("gone"), only.safe)
        assertEquals(0, only.kept)

        val without = space().find(photos, 10, deletedToo = false, isOld)
        assertEquals(listOf("old"), without.safe)
        assertEquals(emptySet<String>(), without.lastCopies)
    }

    @Test
    fun `a file goes only if it is still the one that was backed up`() {
        states += mapOf("gone" to "deleted", "trash" to "trashed", "other" to "new")
        for (state in listOf("present", "deleted")) {
            states["replaced"] = state
            assertEquals(listOf("a"), space().find(listOf("a", "replaced"), 10, deletedToo = true).safe)
            read.clear()
        }
        val found = space().find(listOf("a", "gone", "replaced", "trash", "other"), 10, deletedToo = true)
        assertEquals(listOf("a", "gone"), found.safe)
        assertEquals(setOf("gone"), found.lastCopies)
        assertEquals("the changed one, and one that this account never had", 2, found.kept)
        assertEquals(1, found.inTrash)
        assertEquals("reads nothing that stays anyway", listOf("a", "gone", "replaced"), read)
    }

    @Test
    fun `what has changed while the files were read stays`() {
        states += mapOf("gone" to "deleted", "back" to "deleted")
        val photos = listOf("a", "gone", "back", "thrown", "lost", "written", "closed", "unreadable")
        closed += "unreadable"
        val space = space()
        val found = space.find(photos, 10, deletedToo = true)
        assertEquals(photos - "unreadable", found.safe)
        assertEquals(1, found.kept)
        read.clear()

        assertEquals(found.safe, space.again(found).safe)
        states += mapOf("back" to "present", "thrown" to "trashed", "lost" to "new")
        written += "written"
        closed += "closed"
        val again = space.again(found)
        assertEquals(listOf("a", "gone"), again.safe)
        assertEquals(setOf("gone"), again.lastCopies)
        assertEquals(6, again.kept)
        assertEquals(listOf(true, false), listOf(space.isAsBefore("a"), space.isAsBefore("written")))
        assertFalse("nobody has looked at it", space.isAsBefore("unreadable"))
        assertEquals("reads no file a second time", emptyList<String>(), read)
    }

    @Test
    fun `goes on where the last question to Android ended`() {
        states["x"] = "new"
        val photos = (1..500).map { "p$it" }
        val found = space().find(photos, 300)
        assertEquals(photos.take(300), found.safe)
        assertTrue(found.more)
        assertEquals(2, questions)
        assertFalse(space().find(photos.drop(300), 300).more)
    }

    @Test
    fun `nothing goes without an answer`() {
        assertThrows(ApiError::class.java) { space().find(listOf("a"), 10) }
        assertEquals(emptyList<String>(), space().find(emptyList(), 10).safe)
    }
}
