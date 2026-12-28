package io.github.jome92.arciva.download

import java.io.IOException
import java.util.concurrent.CopyOnWriteArrayList
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class FileLoaderTest {
    private val server = MockWebServer()
    private val seen = CopyOnWriteArrayList<RecordedRequest>()
    private var content = bytes(1)
    private var tag: String? = "\"one\""

    /** Answers a question for a part, as the server of Arciva does. */
    private var knowsParts = true

    /** After so many bytes, the connection breaks. */
    private var breaksAfter: Int? = null
    private var special: MockResponse? = null
    private var isOther = false
    private var stopAt = Long.MAX_VALUE
    private var loaded = 0L

    private fun bytes(seed: Int) = ByteArray(1_000_000) { (it * 31 + it / 251 + seed).toByte() }

    private class MemoryPart : Part {
        var content = ByteArray(0)
        override val length get() = content.size.toLong()
        override fun write(anew: Boolean, fill: (write: (ByteArray, Int) -> Unit) -> Unit) {
            if (anew) content = ByteArray(0)
            fill { bytes, length -> content += bytes.copyOf(length) }
        }
    }

    private class Kept : PartMemory {
        override var version: String? = null
        override var total: Long? = null
        var lost = 0
        override fun begin(version: String?, total: Long?, isLost: Boolean) {
            this.version = version
            this.total = total
            if (isLost) lost++
        }
        override fun forget() {
            version = null
            total = null
        }
    }

    private val part = MemoryPart()
    private val kept = Kept()

    @Before
    fun start() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                seen += request
                special?.let { return it }
                val range = request.getHeader("Range")?.takeIf { knowsParts && request.getHeader("If-Range") == tag }
                val from = range?.removePrefix("bytes=")?.removeSuffix("-")?.toInt() ?: 0
                val answer = MockResponse().setBody(Buffer().write(content, from, content.size - from))
                tag?.let { answer.setHeader("ETag", it) }
                if (range != null) answer.setResponseCode(206).setHeader("Content-Range", "bytes $from-${content.size - 1}/${content.size}")
                breaksAfter?.let { answer.setBody(Buffer().write(content, from, it)).setHeader("Content-Length", content.size - from).setSocketPolicy(SocketPolicy.DISCONNECT_AT_END) }
                return answer
            }
        }
        server.start()
    }

    @After
    fun stop() = server.shutdown()

    private fun load() = FileLoader(
        server.url("/v1/a.zip?x=1").toString(), { "session=1" }, { if (isOther) throw IOException("other") }, { loaded >= stopAt },
    ) { now, _ -> loaded = now }.load(part, kept)

    private fun breakOff() {
        breaksAfter = 300_000
        assertThrows(IOException::class.java) { load() }
        breaksAfter = null
        assertTrue("${part.length}", part.length in 1 until content.size)
    }

    @Test
    fun loadsAFile() {
        assertTrue(load())
        assertArrayEquals(content, part.content)
        assertEquals("session=1", seen.single().getHeader("Cookie"))
        assertNull(seen.single().getHeader("Range"))
        assertEquals("/v1/a.zip?x=1", seen.single().path)
    }

    @Test
    fun goesOnWhereItWas() {
        breakOff()
        val have = part.length
        assertTrue(load())
        assertArrayEquals(content, part.content)
        assertEquals("bytes=$have-" to "\"one\"", seen[1].run { getHeader("Range") to getHeader("If-Range") })
        assertEquals(0, kept.lost)
    }

    @Test
    fun beginsAnewWithAnotherVersion() {
        breakOff()
        content = bytes(2)
        tag = "\"two\""
        assertTrue(load())
        assertArrayEquals(content, part.content)
        assertEquals(1, kept.lost)
    }

    @Test
    fun beginsAnewWithoutAPromiseOfTheSameFile() {
        for (promise in listOf(null, "W/\"one\"")) {
            tag = promise
            breakOff()
            assertTrue(load())
            assertArrayEquals(content, part.content)
            assertNull(seen.last().getHeader("Range"))
            part.content = ByteArray(0)
            kept.forget()
        }
        assertEquals(2, kept.lost)
    }

    @Test
    fun beginsAnewIfTheServerDoesNotKnowParts() {
        knowsParts = false
        breakOff()
        assertTrue(load())
        assertArrayEquals(content, part.content)
        assertEquals(1, kept.lost)
    }

    /** A server or proxy that answers with a part, but of another file or from another place. */
    @Test
    fun neverPutsTwoVersionsTogether() {
        val answers = listOf(
            { have: Long -> "bytes $have-999999/1000000" to "\"two\"" },
            { have: Long -> "bytes ${have - 1}-999999/1000000" to "\"one\"" },
            { have: Long -> "bytes $have-1999999/2000000" to "\"one\"" },
        )
        for (answer in answers) {
            breakOff()
            val before = part.content
            val (range, version) = answer(part.length)
            special = MockResponse().setResponseCode(206).setHeader("Content-Range", range).setHeader("ETag", version).setBody("other")
            assertThrows(IOException::class.java) { load() }
            assertArrayEquals(before, part.content)
            special = null
            assertTrue(load())
            assertArrayEquals(content, part.content)
            part.content = ByteArray(0)
            kept.forget()
        }
    }

    @Test
    fun asksNobodyElse() {
        isOther = true
        assertThrows(IOException::class.java) { load() }
        breaksAfter = null
        assertTrue(seen.isEmpty())
        // Also not when it goes on.
        isOther = false
        breakOff()
        isOther = true
        assertThrows(IOException::class.java) { load() }
        assertEquals(1, seen.size)
    }

    @Test
    fun stopsAndGoesOnLater() {
        stopAt = 200_000
        assertFalse(load())
        assertTrue(part.length in 200_000 until content.size)
        stopAt = Long.MAX_VALUE
        assertTrue(load())
        assertArrayEquals(content, part.content)
        // What is complete is not asked for again.
        assertTrue(load())
        assertEquals(2, seen.size)
    }

    @Test
    fun knowsWhatIsWorthAnotherTry() {
        for (status in listOf(401, 404, 409, 410)) {
            special = MockResponse().setResponseCode(status)
            assertEquals(status, assertThrows(Refused::class.java) { load() }.status)
        }
        // The login page of a hotel, and a proxy whose server is not there.
        for (status in listOf(302, 429, 502, 503)) {
            special = MockResponse().setResponseCode(status).setHeader("Location", "/welcome")
            assertFalse(assertThrows(IOException::class.java) { load() } is Refused)
        }
        assertEquals(8, seen.size)
        assertEquals(0, part.length)
    }
}
