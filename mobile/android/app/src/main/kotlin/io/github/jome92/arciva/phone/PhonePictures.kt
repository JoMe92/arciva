package io.github.jome92.arciva.phone

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.LruCache
import android.util.Size
import android.webkit.WebResourceResponse
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.PhonePhoto
import io.github.jome92.arciva.offline.Offline
import java.io.ByteArrayOutputStream
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream
import kotlin.math.sqrt

/** Shows photos of the phone in the interface, which loads them like those of the server. */
class PhonePictures(private val context: Context) {
    /** Tiles that were shown. Whoever scrolls back does not wait until they are made again. */
    private val small = object : LruCache<String, ByteArray>(SMALL_BYTES) {
        override fun sizeOf(key: String, value: ByteArray) = value.size
    }

    /** Without `size`, it is the whole photo if the WebView can show it, otherwise a large picture of it. */
    fun answer(address: Uri): WebResourceResponse = try {
        original(address) ?: picture(address)
    } catch (_: IOException) {
        missing()
    } catch (_: SecurityException) {
        missing()
    }

    private fun picture(address: Uri): WebResourceResponse {
        val photo = uriOf(address.path.orEmpty()) ?: throw FileNotFoundException()
        val size = address.getQueryParameter("size")?.toIntOrNull()?.coerceIn(64, LARGE)
        val key = "${address.path} $size"
        small.get(key)?.let { return response(200, "image/jpeg", it.inputStream()) }
        val type = context.contentResolver.getType(photo)
        return if (size == null && type in SHOWN) {
            val stream = context.contentResolver.openInputStream(photo) ?: throw FileNotFoundException()
            response(200, type!!, stream)
        } else {
            val file = ByteArrayOutputStream()
            picture(photo, size ?: LARGE).compress(Bitmap.CompressFormat.JPEG, 85, file)
            val content = file.toByteArray()
            if (size != null) small.put(key, content)
            response(200, "image/jpeg", content.inputStream())
        }
    }

    /**
     * The photo from which one of the server was made, in full size. The backup knows it if the
     * file is still here and was not changed since then. Null for all other addresses.
     */
    private fun original(address: Uri): WebResourceResponse? {
        val asset = ORIGINAL.matchEntire(address.path.orEmpty())?.groupValues?.get(1) ?: return null
        val account = BackupSettings(context).account ?: throw FileNotFoundException()
        // Somebody else may use the app at the moment.
        if (Offline.owner?.account != account) throw FileNotFoundException()
        val log = BackupLog.of(context, Server.saved(context), account)
        // One of the copies may be deleted or changed by now.
        val photo = log.filesOf(asset).firstNotNullOfOrNull { (key, version) -> Uri.parse(key).takeIf { versionOf(it) == version } }
            ?: throw FileNotFoundException()
        val most = address.getQueryParameter("pixels")?.toLongOrNull() ?: Long.MAX_VALUE
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(photo)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        val pixels = bounds.outWidth.toLong() * bounds.outHeight
        if (pixels <= 0) throw FileNotFoundException()
        val type = context.contentResolver.getType(photo)
        if (type in SHOWN && pixels <= most) {
            return response(200, type!!, context.contentResolver.openInputStream(photo) ?: throw FileNotFoundException())
        }
        // The WebView does not know HEIC.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) throw FileNotFoundException()
        val decoded = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, photo)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
            val scale = minOf(1.0, sqrt(most.toDouble() / pixels))
            val width = (info.size.width * scale).toInt().coerceAtLeast(1)
            decoder.setTargetSize(width, (info.size.height * scale).toInt().coerceAtLeast(1))
        }
        val file = ByteArrayOutputStream()
        decoded.compress(Bitmap.CompressFormat.JPEG, 97, file)
        decoded.recycle()
        return response(200, "image/jpeg", file.toByteArray().inputStream())
    }

    /** The same as in [PhonePhoto]. */
    private fun versionOf(photo: Uri): String? {
        val columns = arrayOf(MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.DATE_MODIFIED)
        return context.contentResolver.query(photo, columns, null, null, null)
            ?.use { if (it.moveToFirst()) "${it.getLong(0)}-${it.getLong(1)}" else null }
    }

    private fun picture(photo: Uri, size: Int): Bitmap {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return context.contentResolver.loadThumbnail(photo, Size(size, size), null)
        }
        val id = ContentUris.parseId(photo)
        @Suppress("DEPRECATION")
        val picture = if ("video" in photo.pathSegments) {
            val kind = MediaStore.Video.Thumbnails.MINI_KIND
            MediaStore.Video.Thumbnails.getThumbnail(context.contentResolver, id, kind, null)
        } else {
            val kind = MediaStore.Images.Thumbnails.MINI_KIND
            MediaStore.Images.Thumbnails.getThumbnail(context.contentResolver, id, kind, null)
        }
        return picture ?: throw FileNotFoundException()
    }

    // An empty answer: with null, the WebView would ask the server.
    private fun missing() = response(404, "text/plain", ByteArray(0).inputStream())

    private fun response(status: Int, type: String, content: InputStream) = WebResourceResponse(
        type,
        null,
        status,
        if (status == 200) "OK" else "Not Found",
        // What is missing now can be there after the next backup.
        mapOf("Cache-Control" to if (status == 200) "private, max-age=86400" else "no-store", "X-Content-Type-Options" to "nosniff"),
        content,
    )

    companion object {
        const val PATH = "/_phone/"
        private const val LARGE = 2048
        private const val SMALL_BYTES = 16 * 1024 * 1024
        private val ORIGINAL = Regex("${PATH}original/([0-9a-f-]{1,36})")
        private val SHOWN = setOf("image/jpeg", "image/png", "image/webp", "image/gif")
        private val ADDRESS = Regex("$PATH(image|video|file)/(\\d{1,18})")

        /** The part of the address that names a photo, such as `image/12`. */
        fun idOf(uri: Uri): String {
            val kind = when {
                "images" in uri.pathSegments -> "image"
                "video" in uri.pathSegments -> "video"
                else -> "file"
            }
            return "$kind/${ContentUris.parseId(uri)}"
        }

        fun uriOf(path: String): Uri? {
            val (kind, id) = ADDRESS.matchEntire(path)?.destructured ?: return null
            val collection = when (kind) {
                "image" -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                "video" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                else -> MediaStore.Files.getContentUri("external")
            }
            return ContentUris.withAppendedId(collection, id.toLong())
        }
    }
}
