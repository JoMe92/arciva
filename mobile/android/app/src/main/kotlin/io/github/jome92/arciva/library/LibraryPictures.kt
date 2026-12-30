package io.github.jome92.arciva.library

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import android.util.LruCache
import android.util.Size
import android.webkit.WebResourceResponse
import androidx.annotation.RequiresApi
import androidx.core.graphics.createBitmap
import androidx.core.graphics.scale
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.backup.PhoneMedia
import io.github.jome92.arciva.backup.PhonePhoto
import io.github.jome92.arciva.offline.AnswerStore
import io.github.jome92.arciva.offline.Offline
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Pictures of photos in the library, by their ID there: `?size=` for one of the usual sizes, or
 * `?pixels=` for the whole photo with at most so many. Always a JPEG that is turned upright.
 */
class LibraryPictures(private val context: Context) {
    private val library by lazy { Library(context) }
    private val media = PhoneMedia(context)

    /** For the grid. Whoever scrolls back does not wait. */
    private val small = object : LruCache<String, ByteArray>(MEMORY_BYTES) {
        override fun sizeOf(key: String, value: ByteArray) = value.size
    }

    /** By the version of the file, so the ID of a photo may change. Android can empty this folder. */
    private val made = AnswerStore(File(context.cacheDir, "library"))
    private val previews = PreviewJobs()

    @Volatile
    private var visible = true

    fun showPreviews(show: Boolean) {
        visible = show
        if (!show) small.evictAll()
    }

    fun stopPreviews() {
        previews.cancelAll()
        budget.reconsider()
        showPreviews(false)
    }

    /** Android cannot read this kind of file. */
    private class Unreadable : IOException()

    fun answer(address: Uri): WebResourceResponse = try {
        val size = address.getQueryParameter("size")
        val pixels = address.getQueryParameter("pixels")
        val id = ADDRESS.matchEntire(address.path.orEmpty())?.groupValues?.get(1)
        val regionId = REGION.matchEntire(address.path.orEmpty())?.groupValues?.get(1)
        when {
            regionId != null -> region(regionId, address.getQueryParameter("part").orEmpty())
            id == null -> empty(404, "Not Found")
            size != null -> size.toIntOrNull()?.takeIf(SIZES::contains)?.let { picture(id, it) } ?: empty(400, "Bad Request")
            else -> pixels?.toLongOrNull()?.takeIf { it > 0 }?.let { budget.run(PictureBudget.Priority.EXPORT) { whole(photo(id), it) } } ?: empty(400, "Bad Request")
        }
    } catch (_: Unreadable) {
        empty(415, "Unsupported Media Type")
    } catch (_: IOException) {
        empty(404, "Not Found")
    } catch (_: SecurityException) {
        empty(403, "Forbidden")
    } catch (_: OutOfMemoryError) {
        empty(507, "Insufficient Storage")
    } catch (_: RuntimeException) {
        // The library cannot be opened, for example. An error here would end the app.
        empty(500, "Internal Error")
    }

    /** The file of a row in the present library. An ID stands for a content, so a changed file does not count. */
    private fun photo(id: String, current: String? = library.scope()): PhonePhoto {
        val scope = current ?: throw FileNotFoundException()
        val places = library.store.placesOf(scope, id)
        if (places.isEmpty()) throw FileNotFoundException()
        return media.read(places.map { it.spot.mediaId }).orEmpty()
            .firstOrNull { file -> places.any { it.spot == file.spot && it.version == file.version } }
            ?: throw FileNotFoundException()
    }

    private fun region(id: String, value: String): WebResourceResponse {
        val part = PhotoRegion.parse(value) ?: return empty(400, "Bad Request")
        val scope = library.scope() ?: throw FileNotFoundException()
        fun allowed(): Boolean {
            if (scope != library.scope() || Offline.isLoggingOut(context) || !media.mayReadSome()) return false
            if (scope.isEmpty() && !Server.isAlone(context)) return false
            val row = library.store.photo(scope, id) ?: return false
            return row.state == PhotoRow.HERE && !row.onServer
        }

        // A pan supersedes only this photo. Comparisons can have several different photos open.
        val request = Any()
        if (pending.put(id, request) != null) budget.reconsider()
        try {
            return budget.run(PictureBudget.Priority.DETAIL, wanted = { pending[id] === request }) {
                if (pending[id] !== request || !allowed()) throw FileNotFoundException()
                val source = photo(id)
                if (source.type != JPEG || source.size !in 1..RegionDecoder.MAX_BYTES) throw Unreadable()
                val file = context.contentResolver.openFileDescriptor(source.uri, "r") ?: throw FileNotFoundException()
                val bytes = RegionDecoder.read(file, part) { pending[id] === request } ?: throw Unreadable()
                // Permission, the file, the account or the row may have changed during the decode.
                if (pending[id] !== request || !allowed()) throw FileNotFoundException()
                val now = photo(id)
                if (now.spot != source.spot || now.version != source.version) throw FileNotFoundException()
                response(200, "OK", bytes, cache = false)
            }
        } finally {
            pending.remove(id, request)
        }
    }

    private fun picture(id: String, size: Int): WebResourceResponse {
        val scope = library.scope() ?: throw FileNotFoundException()
        val source = photo(id, scope)
        val key = "${source.spot.volume}/${source.spot.mediaId} ${source.version} $size"
        small.get(key)?.let { return jpeg(it.inputStream()) }
        made.find(AnswerStore.Kind.PICTURE, key, TOUCH_MS)?.let { return jpeg(it.open()) }

        val content = previews.read("$scope $key") { request ->
            val priority = if (size == 2048) PictureBudget.Priority.DETAIL else PictureBudget.Priority.GRID
            // Leave room for an intermediate bitmap during rotation or scaling and for the codec.
            val bytes = budget.run(priority, 4L * 1024 * 1024 + 16L * size * size, { !request.cancelled }) {
                request.check()
                val bitmap = make(source, size, request)
                try {
                    request.check()
                    compress(bitmap, 85)
                } finally {
                    bitmap.recycle()
                }
            }
            request.check()
            try {
                made.keep(AnswerStore.Kind.PICTURE, key, JPEG, bytes)
                // Include space for the small header and the versioned key.
                space.written(bytes.size + 32L + 3L * key.length, made::trimTo)
            } catch (_: IOException) {
                // The phone is almost full. Then it is made again the next time.
            }
            if (size <= GRID && visible && !request.cancelled) small.put(key, bytes)
            bytes
        }
        // Every reader authorizes its own response, even if another row did the work.
        if (scope != library.scope()) throw FileNotFoundException()
        val now = photo(id, scope)
        if (now.spot != source.spot || now.version != source.version) throw FileNotFoundException()
        return jpeg(content.inputStream())
    }

    private fun make(photo: PhonePhoto, size: Int, request: PreviewJobs.Request): Bitmap {
        val film = photo.type.startsWith("video/")
        // Android has small pictures already, which is much faster than to read the photo.
        val ready = if (size <= GRID && !isWronglyTurned(photo)) thumbnail(photo, size, request) else null
        request.check()
        if (ready != null && isGoodFor(ready, photo, size)) return fit(ready, size)
        return try {
            fit(if (film) frame(photo, size) else decode(photo) { width, height -> size.toDouble() / max(width, height) }, size)
        } catch (error: Unreadable) {
            // The picture that the camera has put into a RAW file is better than none.
            fit(ready ?: thumbnail(photo, size, request) ?: throw error, size)
        }
    }

    private fun thumbnail(photo: PhonePhoto, size: Int, request: PreviewJobs.Request): Bitmap? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
        val signal = CancellationSignal()
        request.stopProvider = { Thread { signal.cancel() }.start() }
        return try {
            request.check()
            context.contentResolver.loadThumbnail(photo.uri, Size(size, size), signal)
        } catch (_: IOException) {
            // Cancellation can arrive as IOException. It must not trigger the full decoder.
            request.check()
            null
        } finally {
            request.stopProvider = null
        }
    }

    /** Some are too small, or have black bars, as cameras put them into their files. */
    private fun isGoodFor(picture: Bitmap, photo: PhonePhoto, size: Int): Boolean {
        if (photo.width <= 0 || photo.height <= 0) return max(picture.width, picture.height) >= size
        val expected = photo.width.toDouble() / photo.height
        val found = picture.width.toDouble() / picture.height
        return max(picture.width, picture.height) >= minOf(size, max(photo.width, photo.height)) &&
            abs(found / expected - 1) < 0.03
    }

    private fun fit(picture: Bitmap, size: Int): Bitmap {
        val scale = size.toDouble() / max(picture.width, picture.height)
        if (scale >= 1) return picture
        return picture.scale(scaled(picture.width, scale), scaled(picture.height, scale))
    }

    private fun scaled(length: Int, scale: Double) = (length * scale).roundToInt().coerceAtLeast(1)

    private fun frame(photo: PhonePhoto, size: Int): Bitmap {
        val film = MediaMetadataRetriever()
        try {
            film.setDataSource(context, photo.uri)
            val option = MediaMetadataRetriever.OPTION_CLOSEST_SYNC
            val frame = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                // It keeps the shape of the film.
                film.getScaledFrameAtTime(-1, option, size, size)
            } else {
                film.getFrameAtTime(-1, option)
            }
            return frame ?: throw Unreadable()
        } catch (_: RuntimeException) {
            throw Unreadable()
        } finally {
            film.release()
        }
    }

    /** Resolve through the current library again. Never accept a path or a content URI from the page. */
    fun export(scope: String, id: String, edits: String, edge: Int, quality: Int, file: File): Boolean = budget.run(PictureBudget.Priority.EXPORT) {
        if (!DeviceRenderer.available || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@run false
        val photo = photo(id, scope)
        if (!photo.type.startsWith("image/") || isRaw(photo)) return@run false
        val bitmap = decode(photo) { width, height ->
            val limit = sqrt(EXPORT_PIXELS / (width.toLong() * height))
            // A plain copy can be decoded at its final size. Edits can crop or depend on
            // neighbouring pixels, so those must see the whole photo before resizing.
            if (edits == "{}" && edge > 0) minOf(limit, edge.toDouble() / max(width, height)) else limit
        }
        try {
            DeviceRenderer.write(bitmap, edits, edge, quality, file)
        } finally {
            bitmap.recycle()
        }
    }

    private fun whole(photo: PhonePhoto, most: Long): WebResourceResponse {
        if (photo.type.startsWith("video/")) throw Unreadable()
        if (photo.type == JPEG && isUpright(photo)) {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            open(photo).use { BitmapFactory.decodeStream(it, null, bounds) }
            // Without loss, and much faster.
            if (bounds.outWidth > 0 && bounds.outWidth.toLong() * bounds.outHeight <= most) return jpeg(open(photo))
        }
        val picture = decode(photo) { width, height -> sqrt(most.toDouble() / (width.toLong() * height)) }
        return jpeg(compress(picture, 97).inputStream())
    }

    private fun open(photo: PhonePhoto): InputStream =
        context.contentResolver.openInputStream(photo.uri) ?: throw FileNotFoundException()

    private fun orientation(photo: PhonePhoto): Int = try {
        open(photo).use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_UNDEFINED) }
    } catch (error: FileNotFoundException) {
        throw error
    } catch (_: IOException) {
        ExifInterface.ORIENTATION_UNDEFINED
    }

    private fun isUpright(photo: PhonePhoto) =
        orientation(photo).let { it == ExifInterface.ORIENTATION_UNDEFINED || it == ExifInterface.ORIENTATION_NORMAL }

    private fun isRaw(photo: PhonePhoto) = photo.type.startsWith("image/x-") && photo.type != "image/x-ms-bmp"

    /**
     * Android turns a RAW file by what the picture inside it says about itself. Some cameras, such
     * as that of the Pixel, only say it in the file.
     */
    private fun isWronglyTurned(photo: PhonePhoto) = isRaw(photo) && !isUpright(photo)

    /** `scale` gets the size of the whole photo. It is never made larger. */
    private fun decode(photo: PhonePhoto, scale: (Int, Int) -> Double): Bitmap {
        // So that a missing file is not taken for one that cannot be read.
        open(photo).close()
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && !isRaw(photo)) decodeNow(photo, scale) else decodeBefore(photo, scale)
        } catch (_: IOException) {
            throw Unreadable()
        }
    }

    @RequiresApi(Build.VERSION_CODES.P)
    private fun decodeNow(photo: PhonePhoto, scale: (Int, Int) -> Double): Bitmap =
        ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, photo.uri)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
            val by = minOf(1.0, scale(info.size.width, info.size.height))
            if (by < 1) decoder.setTargetSize(shortened(info.size.width, by), shortened(info.size.height, by))
        }

    /** Down, so that a limit of pixels is kept. The little more is for numbers such as 2047.9999. */
    private fun shortened(length: Int, by: Double) = (length * by + 1e-6).toInt().coerceAtLeast(1)

    /** Android 8 does not turn photos itself, and later versions not all RAW files. */
    private fun decodeBefore(photo: PhonePhoto, scale: (Int, Int) -> Double): Bitmap {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open(photo).use { BitmapFactory.decodeStream(it, null, options) }
        if (options.outWidth <= 0) throw Unreadable()
        val by = minOf(1.0, scale(options.outWidth, options.outHeight))
        options.inJustDecodeBounds = false
        // Only halves of halves are possible. The rest is scaled below.
        options.inSampleSize = Integer.highestOneBit((1 / by).toInt().coerceAtLeast(1))
        val width = options.outWidth
        val picture = open(photo).use { BitmapFactory.decodeStream(it, null, options) } ?: throw Unreadable()
        val rest = (by * width / picture.width).toFloat()
        val matrix = Matrix().apply {
            if (rest < 1) postScale(rest, rest)
            val orientation = orientation(photo)
            when (orientation) {
                ExifInterface.ORIENTATION_ROTATE_180, ExifInterface.ORIENTATION_FLIP_VERTICAL -> postRotate(180f)
                ExifInterface.ORIENTATION_ROTATE_90, ExifInterface.ORIENTATION_TRANSPOSE -> postRotate(90f)
                ExifInterface.ORIENTATION_ROTATE_270, ExifInterface.ORIENTATION_TRANSVERSE -> postRotate(270f)
            }
            if (orientation in MIRRORED) postScale(-1f, 1f)
        }
        return Bitmap.createBitmap(picture, 0, 0, picture.width, picture.height, matrix, true)
    }

    private fun compress(picture: Bitmap, quality: Int): ByteArray {
        val file = ByteArrayOutputStream()
        val shown = if (!picture.hasAlpha()) {
            picture
        } else {
            // A JPEG has no transparent parts, and they would become black.
            createBitmap(picture.width, picture.height).also {
                Canvas(it).apply {
                    drawColor(Color.WHITE)
                    drawBitmap(if (isHardware(picture)) picture.copy(Bitmap.Config.ARGB_8888, false) else picture, 0f, 0f, null)
                }
            }
        }
        if (!shown.compress(Bitmap.CompressFormat.JPEG, quality, file)) throw Unreadable()
        return file.toByteArray()
    }

    private fun isHardware(picture: Bitmap) = picture.config == Bitmap.Config.HARDWARE

    private fun jpeg(content: InputStream) = response(200, "OK", content)

    // An empty answer: with null, the WebView would ask the server.
    private fun empty(status: Int, reason: String) = response(status, reason, ByteArray(0).inputStream())

    private fun response(status: Int, reason: String, content: InputStream, cache: Boolean = status == 200) = WebResourceResponse(
        if (status == 200) JPEG else "text/plain",
        null,
        status,
        reason,
        mapOf(
            "Cache-Control" to if (cache) "private, max-age=86400" else "no-store",
            "X-Content-Type-Options" to "nosniff",
        ),
        content,
    )

    companion object {
        const val PATH = "/_phone/library/"
        const val REGIONS = "${PATH}region/"
        private val REGION = Regex("$REGIONS([0-9A-Za-z-]{1,64})")
        private val pending = ConcurrentHashMap<String, Any>()

        fun cancelRegions() {
            pending.clear()
            budget.reconsider()
        }

        private const val JPEG = "image/jpeg"
        // Export and requests of the WebView share the limit even across page changes.
        private val budget = PictureBudget((Runtime.getRuntime().maxMemory() / 4).coerceIn(24L shl 20, 96L shl 20))
        private const val EXPORT_PIXELS = 24_000_000.0
        private const val GRID = 512
        private const val MEMORY_BYTES = 16 * 1024 * 1024
        private const val DISK_BYTES = 256L * 1024 * 1024
        private val space = PreviewSpace(DISK_BYTES)
        private const val TOUCH_MS = 60_000L
        private val SIZES = setOf(256, 512, 1024, 2048)
        private val ADDRESS = Regex("$PATH([0-9A-Za-z-]{1,64})")
        private val MIRRORED = setOf(
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL,
            ExifInterface.ORIENTATION_FLIP_VERTICAL,
            ExifInterface.ORIENTATION_TRANSPOSE,
            ExifInterface.ORIENTATION_TRANSVERSE,
        )
    }
}
