package io.github.jome92.arciva

import io.github.jome92.arciva.backup.Wish
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** The login that the interface has got. */
interface Cookies {
    /** Null only if there is surely none. Otherwise it fails with [LoginUnreadable]. */
    fun read(): String?

    /** The server finds them too large. Returns whether another try makes sense. */
    fun refused() = false

    /** Takes a `Set-Cookie` header: the server prolongs the login while it is used. */
    fun write(header: String)
}

/** Null if it is missing or empty. */
internal fun JSONObject.text(name: String): String? = if (isNull(name)) null else getString(name)

/**
 * A whole number of the interface, for example bytes. `getLong` of Capacitor only takes large ones,
 * and says that a smaller one is missing.
 */
internal fun JSONObject.number(name: String): Long? = (opt(name) as? Number)?.toLong()

/** The server answered, but not with what was asked for. */
class ApiError(val status: Int, message: String) : IOException(message)

/** Nobody knows at the moment whether somebody is logged in. */
class LoginUnreadable(cause: Throwable) : IOException("The login cannot be read at the moment.", cause)

/** An upload that was announced. The server keeps what arrived for a day. */
data class OpenUpload(
    val assetId: String,
    val token: String,
    /** The account has the file already. */
    val known: Boolean = false,
    /** Where the photo goes. */
    val project: String? = null,
)

/** What an account has of a file. */
class KnownFile(val state: String, val assetId: String?)

/** A photo of the server and the checksum of the file that it was made from. */
class SentPhoto(val assetId: String, val sha256: String)

/** The part of the API that the app itself uses. Every call waits for the network. */
class ArcivaApi(
    private val origin: String,
    private val cookies: Cookies,
    /** Before each request, as the device may move to another network meanwhile. */
    private val checkServer: () -> Unit = {},
) {
    class Received(val bytes: Long, val complete: Boolean)

    /** The ID of the account that is logged in. */
    fun account(): String = request("GET", "/auth/me").getString("id")

    /**
     * The same, as the first question of work in the background. In the network of somebody else, nobody
     * answers at the address of the server, so it waits only for a moment. Without a login, every
     * server gives the same answer, so nobody has to ask one.
     */
    fun accountInBackground(): String {
        if (cookies.read().isNullOrEmpty()) throw ApiError(401, "Nobody is logged in.")
        return request("GET", "/auth/me", connectMs = FIRST_MS).getString("id")
    }

    /** What the account has of these files: `new`, `present`, `trashed` or `deleted`. */
    fun check(checksums: List<String>): Map<String, KnownFile> {
        val files = request("POST", "/v1/uploads/check", JSONObject().put("checksums", JSONArray(checksums)))
            .getJSONArray("files")
        return (0 until files.length()).map(files::getJSONObject)
            .associate { it.getString("sha256") to KnownFile(it.getString("state"), it.text("asset_id")) }
    }

    /** What the server can do. Empty for an older one, which does not know the question. */
    fun features(): Set<String> = try {
        val names = request("GET", "/v1/features").getJSONArray("features")
        (0 until names.length()).map(names::getString).toSet()
    } catch (error: ApiError) {
        if (error.status != 404) throw error
        emptySet()
    }

    /** These photos came from the gallery of this phone. */
    fun markFromPhone(photos: List<SentPhoto>) {
        val files = photos.map { JSONObject().put("asset_id", it.assetId).put("sha256", it.sha256) }
        request("POST", "/v1/uploads/from-phone", JSONObject().put("files", JSONArray(files)))
    }

    /** The server has these files, and they are in the gallery of this phone. That ends its doubt where they come from. */
    fun markSeen(checksums: List<String>) {
        request("POST", "/v1/uploads/from-phone", JSONObject().put("seen", JSONArray(checksums)))
    }

    fun begin(
        name: String,
        type: String,
        folder: String?,
        size: Long,
        sha256: String,
        project: String? = null,
        source: String? = null,
        wish: Wish? = null,
    ): OpenUpload {
        val body = JSONObject()
            .put("filename", name)
            .put("mime", type)
            .put("size_bytes", size)
            .put("sha256", sha256)
            .put("folder", folder ?: JSONObject.NULL)
            .put("source", source)
        if (wish != null) {
            body.put("asset_id", wish.assetId)
            wish.marks?.let {
                val marks = JSONObject().put("rating", it.rating).put("color_label", it.colorLabel).put("flag", it.flag).put("at", it.at)
                body.put("marks", marks)
            }
            if (wish.editsFollow) body.put("edits_follow", true)
        }
        val answer = request("POST", (if (project == null) "/v1" else "/v1/projects/$project") + "/uploads/init", body)
        return OpenUpload(
            answer.getString("asset_id"),
            answer.getString("upload_token"),
            answer.optBoolean("known"),
            project,
        )
    }

    /** Can be called again: the server keeps the project that has this ID. */
    fun createProject(id: String, title: String) {
        request("POST", "/v1/projects", JSONObject().put("id", id).put("title", title))
    }

    fun hasProject(id: String): Boolean = try {
        request("GET", "/v1/projects/$id")
        true
    } catch (error: ApiError) {
        if (error.status != 404) throw error
        false
    }

    /** Puts photos into a project that the server has already. */
    fun link(project: String, photos: List<String>) {
        if (photos.isEmpty()) return
        request("POST", "/v1/projects/$project/assets:link", JSONObject().put("asset_ids", JSONArray(photos)))
    }

    fun received(upload: OpenUpload): Received {
        val answer = request("GET", "/v1/uploads/${upload.assetId}", token = upload.token)
        return Received(answer.getLong("received"), answer.getBoolean("complete"))
    }

    /**
     * Sends the rest of a file. The stream begins with the byte at `offset`. Returns whether the
     * account got the same file from somebody else meanwhile.
     */
    fun send(upload: OpenUpload, rest: InputStream, offset: Long, size: Long, onSent: (Int) -> Unit): Boolean {
        val connection = open("PUT", "/v1/uploads/${upload.assetId}", upload.token)
        connection.setRequestProperty("Content-Type", "application/octet-stream")
        connection.setRequestProperty("Upload-Offset", offset.toString())
        // Otherwise the whole file would be kept in memory first.
        connection.setFixedLengthStreamingMode(size - offset)
        connection.doOutput = true
        try {
            val buffer = ByteArray(BUFFER)
            connection.outputStream.use { out ->
                while (true) {
                    val length = readFile { rest.read(buffer) }
                    if (length < 0) break
                    out.write(buffer, 0, length)
                    onSent(length)
                }
            }
            return answer(connection).optBoolean("duplicate")
        } finally {
            connection.disconnect()
        }
    }

    /**
     * Returns the ID of the photo, which can be another one than that of the upload. Null if an
     * older server does not say it.
     */
    fun complete(upload: OpenUpload, known: Boolean = upload.known): String? {
        val answer = request("POST", "/v1/uploads/complete", JSONObject().put("asset_id", upload.assetId), upload.token)
        return answer.text("asset_id") ?: upload.assetId.takeUnless { known }
    }

    private fun open(method: String, path: String, token: String?, connectMs: Int = CONNECT_MS): HttpURLConnection {
        checkServer()
        val connection = URL(origin + path).openConnection() as HttpURLConnection
        connection.sayWhoAsks()
        connection.requestMethod = method
        connection.connectTimeout = connectMs
        // The server reads a large file again before it answers.
        connection.readTimeout = 120_000
        connection.instanceFollowRedirects = false
        connection.setRequestProperty("Accept", "application/json")
        cookies.read()?.let { connection.setRequestProperty("Cookie", it) }
        token?.let { connection.setRequestProperty("X-Upload-Token", it) }
        return connection
    }

    private fun request(
        method: String, path: String, body: JSONObject? = null, token: String? = null, connectMs: Int = CONNECT_MS,
    ): JSONObject {
        val connection = open(method, path, token, connectMs)
        try {
            if (body != null) {
                connection.setRequestProperty("Content-Type", "application/json")
                connection.doOutput = true
                connection.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            return answer(connection)
        } finally {
            connection.disconnect()
        }
    }

    private fun answer(connection: HttpURLConnection): JSONObject {
        val status = connection.responseCode
        // The next run has better ones.
        if (status == TOO_LARGE) cookies.refused()
        connection.headerFields
            .filterKeys { it.equals("Set-Cookie", ignoreCase = true) }
            .values.flatten().forEach(cookies::write)
        val stream = if (status >= 400) connection.errorStream else connection.inputStream
        val text = stream?.reader()?.use { it.readText() }.orEmpty()
        val json = try {
            JSONObject(text)
        } catch (_: JSONException) {
            null
        }
        if (status !in 200..299) {
            throw ApiError(status, (json?.opt("detail") as? String) ?: "The server answered with $status.")
        }
        // A proxy or the login page of a hotel, for example.
        return json ?: throw IOException("This was no answer of Arciva.")
    }

    companion object {
        const val BUFFER = 128 * 1024
        private const val CONNECT_MS = 15_000

        /** Enough for a connection whose first two packets were lost. As long as [Server] waits. */
        private const val FIRST_MS = 5_000

        /** The headers of a request, which are mostly cookies. */
        const val TOO_LARGE = 431

        /** What an account can have of a file. */
        const val NEW = "new"
        const val PRESENT = "present"
        const val TRASHED = "trashed"
        const val DELETED = "deleted"
    }
}

/** A file of the device cannot be read. The connection is fine, so other files can go on. */
class UnreadableFile(cause: Exception) : Exception(cause.message, cause)

/**
 * Only for opening a file or reading a part of it. If a card or a file has disappeared, Android
 * answers with many kinds of exceptions, and an own mistake must not look like a damaged file.
 */
inline fun <T> readFile(read: () -> T): T = try {
    read()
} catch (error: IOException) {
    throw UnreadableFile(error)
} catch (error: RuntimeException) {
    throw UnreadableFile(error)
}
