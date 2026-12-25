package io.github.jome92.arciva.backup

import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Cookies
import io.github.jome92.arciva.OpenUpload
import java.io.ByteArrayInputStream
import java.io.IOException
import java.security.MessageDigest
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

private fun sha(bytes: ByteArray) =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

private class Photo(
    override val name: String,
    val bytes: ByteArray,
    val broken: Boolean = false,
    override val project: String? = null,
) : SourceFile {
    override val key = name
    override val version = "1"
    override val type = "image/jpeg"
    override val folder = "DCIM/Camera"
    override val size = bytes.size.toLong()
    var opened = 0

    override fun open() = if (broken) throw IOException("gone") else ByteArrayInputStream(bytes).also { opened++ }
}

private class Log : SentLog {
    val checksums = mutableMapOf<String, Checksum>()
    val uploads = mutableMapOf<String, OpenUpload>()
    val finished = mutableListOf<String>()
    val failed = mutableMapOf<String, String>()

    override fun checksum(file: SourceFile) = checksums[file.key]
    override fun keepChecksum(file: SourceFile, checksum: Checksum) { checksums[file.key] = checksum }
    override fun upload(file: SourceFile) = uploads[file.key]
    override fun keepUpload(file: SourceFile, upload: OpenUpload) { uploads[file.key] = upload }
    override fun finish(file: SourceFile) { finished += file.key }
    override fun fail(file: SourceFile, reason: String) { failed[file.key] = reason }
}

/** As much of Arciva as the app needs, with the rules of `services/uploads.py`. */
private class FakeArciva : Dispatcher() {
    val states = mutableMapOf<String, String>()
    val parts = mutableMapOf<String, ByteArray>()
    val stored = mutableListOf<ByteArray>()
    val announced = mutableListOf<JSONObject>()
    val paths = mutableListOf<String>()
    var signedIn = true
    var breaksAfterPart = false
    var tooLarge = false
    var busy = false
    private var number = 0

    private fun json(body: JSONObject, status: Int = 200) =
        MockResponse().setResponseCode(status).setBody(body.toString())

    private fun error(status: Int, detail: String) = json(JSONObject().put("detail", detail), status)

    @Synchronized
    override fun dispatch(request: RecordedRequest): MockResponse {
        // A server without a list of its names would refuse others.
        if (request.getHeader("Sec-Arciva-Client") != "android") return error(421, "Unknown host.")
        if (!signedIn || request.getHeader("Cookie") != "session=1") return error(401, "Not authenticated")
        val path = request.path!!
        val id = path.substringAfterLast('/')
        return when {
            path == "/v1/uploads/check" -> {
                val sums = JSONObject(request.body.readUtf8()).getJSONArray("checksums")
                val files = (0 until sums.length()).map {
                    val sum = sums.getString(it)
                    JSONObject().put("sha256", sum).put("state", states[sum] ?: "new")
                }
                json(JSONObject().put("files", JSONArray(files)))
            }
            path.endsWith("/uploads/init") -> {
                if (path == "/v1/projects/gone/uploads/init") return error(404, "Project not found")
                paths += path
                if (tooLarge) return error(413, "The file is larger than 1 MB.")
                announced += JSONObject(request.body.readUtf8())
                parts["${++number}"] = ByteArray(0)
                json(JSONObject().put("asset_id", "$number").put("upload_token", "t$number"), 201)
                    .addHeader("Set-Cookie", "session=1; Path=/")
            }
            path == "/v1/uploads/complete" -> {
                val asset = JSONObject(request.body.readUtf8()).getString("asset_id")
                val bytes = parts.remove(asset) ?: return error(400, "no upload in progress")
                stored += bytes
                states[sha(bytes)] = "present"
                json(JSONObject().put("status", "QUEUED"))
            }
            request.getHeader("X-Upload-Token") != "t$id" || id !in parts -> error(403, "invalid upload token")
            request.method == "GET" ->
                json(JSONObject().put("received", parts[id]!!.size).put("complete", false))
            else -> {
                if (busy) return error(409, "The upload goes on in another request.")
                if (request.getHeader("Upload-Offset") != "${parts[id]!!.size}") return error(409, "Another place")
                var body = request.body.readByteArray()
                if (breaksAfterPart) body = body.copyOf(body.size / 2)
                parts[id] = parts[id]!! + body
                if (breaksAfterPart) {
                    breaksAfterPart = false
                    MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)
                } else {
                    json(JSONObject().put("complete", true))
                }
            }
        }
    }
}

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
        // The server prolonged the login.
        assertEquals(listOf("session=1; Path=/"), received)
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
        assertEquals(listOf("known.jpg", "late.jpg"), log.finished)
    }

    @Test
    fun sendsTheSameFileOnce() {
        send(Photo("a.jpg", bytes(1_000)))
        send(Photo("copy.jpg", bytes(1_000)))
        assertEquals(1, arciva.stored.size)
        assertEquals(listOf("a.jpg", "copy.jpg"), log.finished)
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
