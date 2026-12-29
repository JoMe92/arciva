package io.github.jome92.arciva.offline

import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

private const val HEX = "0123456789abcdef"

/** For the names of files. Each picture on the screen needs some, so `format` would be too slow. */
internal fun hash(text: String): String {
    val bytes = MessageDigest.getInstance("SHA-256").digest(text.toByteArray())
    val name = CharArray(2 * bytes.size)
    bytes.forEachIndexed { index, byte ->
        name[2 * index] = HEX[byte.toInt() shr 4 and 15]
        name[2 * index + 1] = HEX[byte.toInt() and 15]
    }
    return String(name)
}

/** An answer of the server that is kept on this device. */
class StoredAnswer(val path: String, val type: String, val savedAt: Long, private val file: File, private val start: Int) {
    val size get() = file.length() - start

    fun open(): InputStream = file.inputStream().also { stream ->
        var left = start.toLong()
        while (left > 0) {
            val skipped = stream.skip(left)
            if (skipped <= 0) throw IOException("The file is too short.")
            left -= skipped
        }
    }
}

/**
 * Keeps what the server answered, for times without a connection. Lists and pictures are kept
 * apart: pictures make place for newer ones, lists are small and stay.
 */
class AnswerStore(private val folder: File, private val leastSpace: Long = LEAST_SPACE) {
    enum class Kind { LIST, PICTURE }

    private fun fileOf(kind: Kind, path: String): File {
        val key = hash(path)
        return File(folder, "${kind.name.lowercase()}/${key.take(2)}/$key")
    }

    /** Unlike `find`, it does not count as used. */
    fun has(kind: Kind, path: String): Boolean = fileOf(kind, path).isFile

    fun find(kind: Kind, path: String, touchAfterMs: Long = 0): StoredAnswer? {
        val file = fileOf(kind, path)
        val answer = read(file)?.takeIf { it.path == path } ?: return null
        // So that `trim` knows what is still used.
        if (kind == Kind.PICTURE) {
            val now = System.currentTimeMillis()
            if (touchAfterMs == 0L || now - file.lastModified() !in 0 until touchAfterMs) file.setLastModified(now)
        }
        return answer
    }

    private fun read(file: File): StoredAnswer? {
        if (!file.isFile) return null
        return try {
            DataInputStream(file.inputStream().buffered(1_024)).use { stream ->
                val path = stream.readUTF()
                val type = stream.readUTF()
                val savedAt = stream.readLong()
                val size = stream.readInt()
                // As `writeUTF` writes it: the length in two bytes, then the text.
                val start = 2 + path.toByteArray().size + 2 + type.toByteArray().size + 8 + 4
                // Shorter if the phone went off before all of it was on the disk.
                if (file.length() == start.toLong() + size) StoredAnswer(path, type, savedAt, file, start) else null
            }
        } catch (_: IOException) {
            null
        }
    }

    /** Throws if there is too little space. What was kept before stays then. */
    @Throws(IOException::class)
    fun keep(kind: Kind, path: String, type: String, content: ByteArray, now: Long = System.currentTimeMillis()) {
        val file = fileOf(kind, path)
        file.parentFile!!.mkdirs()
        // The photos that the user takes need it more.
        if (kind == Kind.PICTURE && folder.usableSpace < leastSpace) throw IOException("The phone is almost full.")
        val partial = File(folder, "partial-${UUID.randomUUID()}")
        try {
            DataOutputStream(partial.outputStream().buffered()).use {
                it.writeUTF(path)
                it.writeUTF(type)
                it.writeLong(now)
                it.writeInt(content.size)
                it.write(content)
            }
            if (!partial.renameTo(file)) throw IOException("The answer could not be kept.")
            if (kind == Kind.PICTURE) photoOf(path)?.let { photos[folder]?.add(it) }
        } finally {
            partial.delete()
        }
    }

    /**
     * The photos whose smallest picture is here. The first time, it reads the beginning of each
     * file, which takes some seconds with many thousands.
     */
    fun photos(): Set<String> = photos.getOrPut(folder) {
        files(Kind.PICTURE).mapNotNullTo(ConcurrentHashMap.newKeySet()) { file -> read(file)?.path?.let(::photoOf) }
    }

    /** The paths of the lists that are kept. */
    fun lists(): List<String> = files(Kind.LIST).mapNotNull { read(it)?.path }.toList()

    private fun files(kind: Kind) =
        File(folder, kind.name.lowercase()).walk().filter(File::isFile)

    // Projects that the user wants to have with them.

    private fun kept(project: String) = File(folder, "kept/${project.filter { it.isLetterOrDigit() || it == '-' }}")

    fun keptProjects(): List<String> = File(folder, "kept").list()?.sorted().orEmpty()

    /** How many pictures of a project are wanted, and how many are here. */
    fun keptPictures(project: String): Pair<Int, Int> {
        val names = kept(project).takeIf(File::isFile)?.readLines()?.filter { it.isNotEmpty() && it != SMALL }.orEmpty()
        val pictures = File(folder, AnswerStore.Kind.PICTURE.name.lowercase())
        return names.size to names.count { File(pictures, "${it.take(2)}/$it").isFile }
    }

    /** Whether the user wants only the small pictures of a project. */
    fun isKeptSmall(project: String) =
        kept(project).takeIf(File::isFile)?.useLines { it.firstOrNull() } == SMALL

    /** `trim` leaves these pictures alone. */
    fun setKept(project: String, pictures: List<String>?, small: Boolean = false) {
        val file = kept(project)
        if (pictures == null) {
            file.delete()
        } else {
            file.parentFile!!.mkdirs()
            val names = pictures.map { fileOf(Kind.PICTURE, it).name }
            file.writeText((if (small) listOf(SMALL) + names else names).joinToString("\n"))
        }
    }

    /** Removes the pictures that were not shown for the longest time. */
    fun trim(limit: Long) {
        trimTo(limit, limit)
    }

    /** Once over the limit, leave headroom for new previews before the next walk. */
    internal fun trimTo(limit: Long, target: Long): Long {
        val pictures = files(Kind.PICTURE).map { Triple(it, it.length(), it.lastModified()) }.toList()
        var total = pictures.sumOf { it.second }
        if (total <= limit) return total
        photos.remove(folder)
        val wanted = keptProjects().flatMapTo(HashSet()) { kept(it).readLines() }
        for ((file, size, _) in pictures.sortedBy { it.third }) {
            if (total <= target) break
            if (file.name !in wanted && file.delete()) total -= size
        }
        return total
    }

    fun clear(delete: (File) -> Unit = { it.deleteRecursively() }) {
        try {
            folder.vanish(delete)
        } finally {
            photos.remove(folder)
        }
    }

    companion object {
        /** The first line of a project of which only small pictures are kept. No file has this name. */
        private const val SMALL = "small"

        /** What `photos` has found, by folder. */
        private val photos = ConcurrentHashMap<File, MutableSet<String>>()
        private val SMALLEST = Regex("/v1/assets/([0-9a-f-]{36})/thumbs/.*")

        private fun photoOf(path: String) = SMALLEST.matchEntire(path)?.groupValues?.get(1)

        /** Pictures leave this much free on the phone. */
        const val LEAST_SPACE = 500L * 1024 * 1024
    }
}
