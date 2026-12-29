package io.github.jome92.arciva.backup

import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Cookies
import io.github.jome92.arciva.OpenUpload
import java.io.ByteArrayInputStream
import java.io.IOException
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class SenderTest {
    private val server = MockWebServer()
    private val arciva = FakeArciva()
    private val log = Log()
    private val received = mutableListOf<String>()
    private val cookies = object : Cookies {
        override fun read() = "session=1"
        override fun write(header: String) { received += header }
    }

    @Before
    fun start() {
        server.dispatcher = arciva
        server.start()
    }

    @After
    fun stop() = server.shutdown()

    private fun api() = ArcivaApi("http://127.0.0.1:${server.port}", cookies)

    private fun send(vararg files: SourceFile, stopped: () -> Boolean = { false }) =
        Sender(api(), log, stopped).send(files.asSequence())

    private fun bytes(size: Int, seed: Int = 1) = ByteArray(size) { (it * seed % 251).toByte() }

    @Test
    fun sendsWhatIsNew() {
        val photo = Photo("a.jpg", bytes(400_000))
        assertTrue(send(photo))
        assertArrayEquals(photo.bytes, arciva.stored.single())
        assertEquals(listOf("a.jpg"), log.finished)
        val info = arciva.announced.single()
        assertEquals(sha(photo.bytes), info.getString("sha256"))
        assertEquals(400_000, info.getInt("size_bytes"))
        assertEquals("DCIM/Camera", info.getString("folder"))
        assertFalse("an older server refuses other values than phone", info.has("source"))
        // The server prolonged the login.
        assertEquals(listOf("session=1; Path=/"), received)
    }

    /** Otherwise the server takes the file for one of an older app, and the AI never sees it. */
    @Test
    fun saysWhereEachFileComesFrom() {
        arciva.features += "upload-sources"
        val files = FileOrigin.entries.mapIndexed { number, from ->
            object : Photo("$from.jpg", bytes(900, number + 1)) {
                override val origin = from
            }
        }
        assertTrue(send(*files.toTypedArray()))
        val said = arciva.announced.associate { it.getString("filename").removeSuffix(".jpg") to it.getString("source") }
        assertEquals(
            FileOrigin.entries.associate { it.name to "unknown" } + mapOf("GALLERY" to "phone", "CARD" to "not-phone"),
            said,
        )
    }

    @Test
    fun saysWhichFilesOfTheServerAreInTheGallery() {
        val files = listOf(FileOrigin.GALLERY to "present", FileOrigin.GALLERY to "trashed", FileOrigin.CARD to "present", FileOrigin.SAVED to "present")
            .mapIndexed { number, (from, state) ->
                object : Photo("$number.jpg", bytes(900, number + 1)) {
                    override val origin = from
                }.also { arciva.states[sha(it.bytes)] = state }
            }
        val fresh = object : Photo("new.jpg", bytes(900, 9)) {
            override val origin = FileOrigin.GALLERY
        }
        // An older server does not know the question.
        assertTrue(send(*files.toTypedArray()))
        assertTrue(arciva.seen.isEmpty())
        arciva.features += "upload-sources"
        assertTrue(send(*files.toTypedArray(), fresh))
        assertEquals(files.take(2).map { sha(it.bytes) }, arciva.seen)
    }

    @Test
    fun doesNotSendWhatTheServerKnows() {
        val photos = listOf("present", "trashed", "deleted").mapIndexed { index, state ->
            Photo("$state.jpg", bytes(1_000, index + 2)).also { arciva.states[sha(it.bytes)] = state }
        }
        assertTrue(send(*photos.toTypedArray()))
        assertEquals(photos.map { it.name }, log.finished)
        assertTrue(arciva.announced.isEmpty())
    }

    @Test
    fun putsPhotosIntoTheirProject() {
        val known = Photo("known.jpg", bytes(1_000), project = "7")
        // The user imports it on purpose, so it is also added if the library has it.
        arciva.states[sha(known.bytes)] = "present"
        assertTrue(send(known, Photo("late.jpg", bytes(2_000), project = "gone")))
        assertEquals(listOf("/v1/projects/7/uploads/init", "/v1/uploads/init"), arciva.paths)
        assertTrue(arciva.linked.isEmpty())
        assertEquals(listOf("known.jpg", "late.jpg"), log.finished)
    }

    @Test
    fun sendsTheSameFileOnce() {
        send(Photo("a.jpg", bytes(1_000)))
        send(Photo("copy.jpg", bytes(1_000)))
        assertEquals(1, arciva.stored.size)
        assertEquals(listOf("a.jpg", "copy.jpg"), log.finished)
    }

    /** Such as a photo that the user deletes while the backup runs. Android says it in many ways. */
    @Test
    fun aFileThatDisappearsDoesNotStopTheOthers() {
        for (error in listOf(IllegalArgumentException("not a child"), IllegalStateException(), SecurityException(), IOException())) {
            val name = error.javaClass.simpleName
            // Before it is read, in its middle, and between its checksum and its upload.
            val lost = listOf(
                object : Photo("$name-1.jpg", bytes(900, 3)) {
                    override fun open(): ByteArrayInputStream = throw error
                },
                object : Photo("$name-2.jpg", bytes(900, 4)) {
                    override fun open() = object : ByteArrayInputStream(bytes) {
                        override fun read(buffer: ByteArray): Int = throw error
                    }
                },
                object : Photo("$name-3.jpg", bytes(900, 5)) {
                    override fun open() = if (opened > 0) throw error else super.open()
                },
            )
            assertTrue(send(lost[0], lost[1], lost[2], Photo("$name.jpg", bytes(900, name.length))))
            assertEquals("$name.jpg", log.finished.last())
            assertEquals(lost.map { it.name }.toSet(), log.failed.keys.filter { it.startsWith("$name-") }.toSet())
        }
        assertEquals(setOf("The file cannot be read."), log.failed.values.toSet())
        assertEquals(4, log.finished.size)
    }

    /** It would say that the photo is damaged, and nobody would find the mistake. */
    @Test
    fun anOwnMistakeIsNoUnreadableFile() {
        val photo = Photo("a.jpg", bytes(900))
        assertThrows(IllegalStateException::class.java) { send(photo, stopped = { error("a mistake") }) }
        assertThrows(IllegalStateException::class.java) { Checksum.of(photo) { error("a mistake") } }
        assertTrue(log.failed.isEmpty())
    }

    @Test
    fun goesOnAfterABreak() {
        val photo = Photo("film.mp4", bytes(3_000_000))
        arciva.breaksAfterPart = true
        assertThrows(IOException::class.java) { send(photo) }
        assertTrue(log.finished.isEmpty() && log.failed.isEmpty())

        assertTrue(send(photo))
        assertArrayEquals(photo.bytes, arciva.stored.single())
        assertEquals("one announcement", 1, arciva.announced.size)
        // Once for the checksum, and once for each try to send.
        assertEquals(3, photo.opened)
    }

    @Test
    fun beginsAgainIfTheServerForgotTheUpload() {
        val photo = Photo("a.jpg", bytes(1_000))
        log.uploads["a.jpg"] = OpenUpload("99", "old")
        assertTrue(send(photo))
        assertArrayEquals(photo.bytes, arciva.stored.single())
    }

    @Test
    fun oneBadFileDoesNotStopTheOthers() {
        assertTrue(send(Photo("bad.jpg", bytes(10), broken = true), Photo("good.jpg", bytes(1_000))))
        assertEquals(listOf("good.jpg"), log.finished)
        assertEquals(setOf("bad.jpg"), log.failed.keys)

        arciva.tooLarge = true
        assertTrue(send(Photo("large.mp4", bytes(2_000))))
        assertEquals("The file is larger than 1 MB.", log.failed["large.mp4"])
        assertEquals(setOf("large.mp4"), log.tooLarge)
    }

    /** The user can make place, so no file has failed. */
    @Test
    fun stopsAtAFullServer() {
        arciva.full = true
        val error = assertThrows(ApiError::class.java) { send(Photo("a.jpg", bytes(10)), Photo("b.jpg", bytes(20))) }
        assertEquals(507, error.status)
        assertTrue(log.finished.isEmpty() && log.failed.isEmpty())
        arciva.full = false
        assertTrue(send(Photo("a.jpg", bytes(10)), Photo("b.jpg", bytes(20))))
        assertEquals(2, log.finished.size)
    }

    /** It asks nobody who is there, as every server says the same. */
    @Test
    fun asksNobodyWithoutALogin() {
        var login: String? = null
        val nobody = object : Cookies {
            override fun read() = login
            override fun write(header: String) = Unit
        }
        val api = ArcivaApi("http://127.0.0.1:${server.port}", nobody)
        assertEquals(401, assertThrows(ApiError::class.java) { api.accountInBackground() }.status)
        assertEquals(0, server.requestCount)
        login = "session=1"
        assertEquals("me", api.accountInBackground())
        assertEquals(1, server.requestCount)
    }

    @Test
    fun waitsForTheLogin() {
        arciva.signedIn = false
        val error = assertThrows(ApiError::class.java) { send(Photo("a.jpg", bytes(10))) }
        assertEquals(401, error.status)
        assertTrue(log.failed.isEmpty())
    }

    @Test
    fun stopsInTheMiddleOfAFile() {
        val photo = Photo("film.mp4", bytes(3_000_000))
        var calls = 0
        assertFalse(send(photo, stopped = { ++calls > 30 }))
        assertTrue(arciva.stored.isEmpty() && log.finished.isEmpty() && log.failed.isEmpty())
        // The server may still be busy with the first part.
        val sent = (1..20).any {
            try {
                send(photo)
            } catch (_: IOException) {
                Thread.sleep(100)
                false
            }
        }
        assertTrue(sent)
        assertArrayEquals(photo.bytes, arciva.stored.single())
    }

    @Test
    fun aBusyServerIsNoFaultOfTheFile() {
        val photo = Photo("film.mp4", bytes(300_000))
        arciva.busy = true
        assertThrows(IOException::class.java) { send(photo) }
        assertTrue(log.finished.isEmpty() && log.failed.isEmpty())
        arciva.busy = false
        assertTrue(send(photo))
        assertArrayEquals(photo.bytes, arciva.stored.single())
    }
}
