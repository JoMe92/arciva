package io.github.jome92.arciva.backup

import io.github.jome92.arciva.OpenUpload
import java.io.ByteArrayInputStream
import java.io.IOException
import java.security.MessageDigest
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.json.JSONArray
import org.json.JSONObject

fun sha(bytes: ByteArray) =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

open class Photo(
    override val name: String,
    val bytes: ByteArray,
    val broken: Boolean = false,
    override val project: String? = null,
) : SourceFile {
    override val key = name
    override val version = "1"
    override val type = "image/jpeg"
    override val folder: String? = "DCIM/Camera"
    override val origin = FileOrigin.CARD
    override val size = bytes.size.toLong()
    var opened = 0

    override fun open() = if (broken) throw IOException("gone") else ByteArrayInputStream(bytes).also { opened++ }
}

/** Like `BackupLog`, without a database. */
class Log : BackupMemory {
    val checksums = mutableMapOf<String, Checksum>()
    val uploads = mutableMapOf<String, OpenUpload>()
    val finished = mutableListOf<String>()
    val failed = mutableMapOf<String, String>()
    val tooLarge = mutableSetOf<String>()
    val made = mutableSetOf<String>()
    val gone = mutableSetOf<String>()
    val sentByPhone = mutableListOf<SentFile>()
    private val rows = mutableMapOf<String, Entry>()

    fun project(key: String) = rows[key]?.project

    override var marked = false
    override var seen = false
    override fun entries(): Map<String, Entry> = rows.toMap()
    override fun sentByPhone(): List<SentFile> = sentByPhone
    override fun checksum(file: SourceFile) = checksums[file.key]
    override fun keepChecksum(file: SourceFile, checksum: Checksum) {
        checksums[file.key] = checksum
        rows[file.key] = Entry(file.version, Entry.OPEN)
    }
    override fun upload(file: SourceFile) = uploads[file.key]
    override fun keepUpload(file: SourceFile, upload: OpenUpload) { uploads[file.key] = upload }
    override fun finish(file: SourceFile, project: String?) {
        uploads -= file.key
        finished += file.key
        rows[file.key] = Entry(file.version, Entry.DONE, project = project, doneAt = finished.size.toLong(), sha256 = checksums[file.key]?.sha256)
    }
    override fun fail(file: SourceFile, reason: String, tooLarge: Boolean) {
        failed[file.key] = reason
        if (tooLarge) this.tooLarge += file.key
        rows[file.key] = Entry(file.version, Entry.FAILED, reason, tooLarge = tooLarge)
    }
    override fun isMade(project: String) = project in made
    override fun keepMade(project: String) { made += project }
    override fun isGone(project: String) = project in gone
    override fun keepGone(project: String) { gone += project }
}

/** As much of Arciva as the app needs, with the rules of `services/uploads.py`. */
class FakeArciva : Dispatcher() {
    val states = mutableMapOf<String, String>()
    val parts = mutableMapOf<String, ByteArray>()
    val stored = mutableListOf<ByteArray>()
    val announced = mutableListOf<JSONObject>()
    val paths = mutableListOf<String>()
    var signedIn = true
    var breaksAfterPart = false
    var tooLarge = false
    var full = false
    var busy = false
    val features = mutableListOf<String>()

    /** False for a server from before it could say this. */
    var saysFeatures = true
    val marked = mutableListOf<String>()
    val seen = mutableListOf<String>()

    /** Projects that were created, also those that the user has deleted again. */
    val created = mutableListOf<String>()
    val projects = mutableSetOf("7")

    /** Photos that were put into a project without their bytes. */
    val linked = mutableListOf<String>()

    /** What happens right before the answer to a request. */
    var before: (path: String) -> Unit = {}
    private var number = 0

    /** IDs of photos that came with the one of the phone, by their checksum. */
    val ids = mutableMapOf<String, String>()

    /** IDs that another account has. */
    val taken = mutableSetOf<String>()

    private fun photo(sum: String) = ids[sum] ?: "photo-${sum.take(8)}"

    private fun json(body: JSONObject, status: Int = 200) =
        MockResponse().setResponseCode(status).setBody(body.toString())

    private fun error(status: Int, detail: String) = json(JSONObject().put("detail", detail), status)

    @Synchronized
    override fun dispatch(request: RecordedRequest): MockResponse {
        // A server without a list of its names would refuse others.
        if (request.getHeader("Sec-Arciva-Client") != "android") return error(421, "Unknown host.")
        if (!signedIn || request.getHeader("Cookie") != "session=1") return error(401, "Not authenticated")
        val path = request.path!!
        before(path)
        val id = path.substringAfterLast('/')
        return when {
            path == "/v1/uploads/check" -> {
                val sums = JSONObject(request.body.readUtf8()).getJSONArray("checksums")
                val files = (0 until sums.length()).map {
                    val sum = sums.getString(it)
                    JSONObject().put("sha256", sum).put("state", states[sum] ?: "new")
                        .put("asset_id", if (states[sum] in setOf("present", "trashed")) photo(sum) else JSONObject.NULL)
                }
                json(JSONObject().put("files", JSONArray(files)))
            }
            path == "/v1/features" ->
                if (saysFeatures) json(JSONObject().put("features", JSONArray(features))) else error(404, "Not Found")
            path == "/v1/uploads/from-phone" -> {
                val body = JSONObject(request.body.readUtf8())
                body.optJSONArray("seen")?.let { sums -> seen += (0 until sums.length()).map(sums::getString) }
                val files = body.optJSONArray("files") ?: JSONArray()
                marked += (0 until files.length()).map { files.getJSONObject(it).getString("asset_id") }
                json(JSONObject().put("marked", files.length()))
            }
            path == "/v1/projects" -> {
                val project = JSONObject(request.body.readUtf8()).getString("id")
                if (project == "of-others") return error(409, "Choose another id for the project.")
                if (projects.add(project)) created += project
                json(JSONObject().put("id", project), 201)
            }
            path.endsWith("/assets:link") -> {
                val project = path.split('/')[3]
                if (project !in projects) return error(404, "Project not found")
                val ids = JSONObject(request.body.readUtf8()).getJSONArray("asset_ids").let { all ->
                    (0 until all.length()).map(all::getString)
                }
                val there = states.filterValues { it == "present" }.keys.map(::photo)
                if (!there.containsAll(ids)) return error(404, "assets not found")
                linked += ids.map { "$project/$it" }
                json(JSONObject().put("linked", ids.size))
            }
            path.startsWith("/v1/projects/") && request.method == "GET" ->
                if (id in projects) json(JSONObject().put("id", id)) else error(404, "Project not found")
            path == "/auth/me" -> json(JSONObject().put("id", "me"))
            path.endsWith("/uploads/init") -> {
                if (path.startsWith("/v1/projects/") && path.split('/')[3] !in projects) return error(404, "Project not found")
                paths += path
                if (full) return error(507, "The space for this account is used up.")
                if (tooLarge) return error(413, "The file is larger than 1 MB.")
                val file = JSONObject(request.body.readUtf8())
                announced += file
                val sum = file.getString("sha256")
                val known = states[sum] in setOf("present", "trashed")
                val wish = file.optString("asset_id").takeIf { "phone-ids" in features && it.isNotEmpty() }
                val asset = when {
                    // If it is known, this is only the ID of the upload.
                    wish == null || known -> "${++number}"
                    // Nothing says why it is another one.
                    wish in taken || ids.any { it.value == wish && it.key != sum } -> "${++number}"
                    else -> wish
                }
                if (wish != null) ids[sum] = asset
                parts[asset] = ByteArray(0)
                json(JSONObject().put("asset_id", asset).put("upload_token", "t$asset").put("known", known), 201)
                    .addHeader("Set-Cookie", "session=1; Path=/")
            }
            path == "/v1/uploads/complete" -> {
                val asset = JSONObject(request.body.readUtf8()).getString("asset_id")
                val bytes = parts.remove(asset) ?: return error(400, "no upload in progress")
                // It is known, so it needs no bytes. An import takes it out of the trash.
                if (bytes.isEmpty()) return json(JSONObject().put("status", "DUPLICATE"))
                stored += bytes
                val known = states.put(sha(bytes), "present") in setOf("present", "trashed")
                val answer = JSONObject().put("status", if (known) "DUPLICATE" else "QUEUED")
                if ("phone-ids" in features) answer.put("asset_id", if (known) photo(sha(bytes)) else asset)
                json(answer)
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
                    val known = states[sha(parts[id]!!)] in setOf("present", "trashed")
                    json(JSONObject().put("complete", true).put("duplicate", known))
                }
            }
        }
    }
}
