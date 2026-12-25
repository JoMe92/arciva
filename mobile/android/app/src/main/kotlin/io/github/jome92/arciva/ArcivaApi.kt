package io.github.jome92.arciva

import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** The login that the interface has got. */
interface Cookies {
    fun read(): String?

    /** Takes a `Set-Cookie` header: the server prolongs the login while it is used. */
    fun write(header: String)
}

/** The server answered, but not with what was asked for. */
class ApiError(val status: Int, message: String) : IOException(message)

/** An upload that was announced. The server keeps what arrived for a day. */
data class OpenUpload(val assetId: String, val token: String, val known: Boolean = false)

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

    /** What the account has of these files: `new`, `present`, `trashed` or `deleted`. */
    fun check(checksums: List<String>): Map<String, String> {
        val files = request("POST", "/v1/uploads/check", JSONObject().put("checksums", JSONArray(checksums)))
            .getJSONArray("files")
        return (0 until files.length()).map(files::getJSONObject)
            .associate { it.getString("sha256") to it.getString("state") }
    }

    fun begin(
        name: String,
        type: String,
        folder: String?,
        size: Long,
        sha256: String,
        project: String? = null,
    ): OpenUpload {
        val body = JSONObject()
            .put("filename", name)
            .put("mime", type)
            .put("size_bytes", size)
            .put("sha256", sha256)
            .put("folder", folder ?: JSONObject.NULL)
        val answer = request("POST", (if (project == null) "/v1" else "/v1/projects/$project") + "/uploads/init", body)
        return OpenUpload(
            answer.getString("asset_id"),
            answer.getString("upload_token"),
            answer.optBoolean("known"),
        )
    }

    /** Can be called again: the server keeps the project that has this ID. */
    fun createProject(id: String, title: String) {
        request("POST", "/v1/projects", JSONObject().put("id", id).put("title", title))
    }

    fun received(upload: OpenUpload): Received {
        val answer = request("GET", "/v1/uploads/${upload.assetId}", token = upload.token)
        return Received(answer.getLong("received"), answer.getBoolean("complete"))
    }

    /** Sends the rest of a file. The stream begins with the byte at `offset`. */
    fun send(upload: OpenUpload, rest: InputStream, offset: Long, size: Long, onSent: (Int) -> Unit) {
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
            answer(connection)
        } finally {
            connection.disconnect()
        }
    }

    fun complete(upload: OpenUpload) {
        request("POST", "/v1/uploads/complete", JSONObject().put("asset_id", upload.assetId), upload.token)
    }

    private fun open(method: String, path: String, token: String?): HttpURLConnection {
        checkServer()
        val connection = URL(origin + path).openConnection() as HttpURLConnection
        connection.sayWhoAsks()
        connection.requestMethod = method
        connection.connectTimeout = 15_000
        // The server reads a large file again before it answers.
        connection.readTimeout = 120_000
        connection.instanceFollowRedirects = false
        connection.setRequestProperty("Accept", "application/json")
        cookies.read()?.let { connection.setRequestProperty("Cookie", it) }
        token?.let { connection.setRequestProperty("X-Upload-Token", it) }
        return connection
    }

    private fun request(method: String, path: String, body: JSONObject? = null, token: String? = null): JSONObject {
        val connection = open(method, path, token)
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
    }
}

/** A file of the device cannot be read. The connection is fine, so other files can go on. */
class UnreadableFile(cause: Exception) : Exception(cause.message, cause)

inline fun <T> readFile(read: () -> T): T = try {
    read()
} catch (error: IOException) {
    throw UnreadableFile(error)
} catch (error: SecurityException) {
    throw UnreadableFile(error)
}
