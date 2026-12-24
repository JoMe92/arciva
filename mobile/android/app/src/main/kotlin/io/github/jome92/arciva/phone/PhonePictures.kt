package io.github.jome92.arciva.phone

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Size
import android.webkit.WebResourceResponse
import java.io.ByteArrayOutputStream
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream

/** Shows photos of the phone in the interface, which loads them like those of the server. */
class PhonePictures(private val context: Context) {
    /** Without `size`, it is the whole photo if the WebView can show it, otherwise a large picture of it. */
    fun answer(address: Uri): WebResourceResponse = try {
        val photo = uriOf(address.path.orEmpty()) ?: throw FileNotFoundException()
        val size = address.getQueryParameter("size")?.toIntOrNull()?.coerceIn(64, LARGE)
        val type = context.contentResolver.getType(photo)
        if (size == null && type in SHOWN) {
            val stream = context.contentResolver.openInputStream(photo) ?: throw FileNotFoundException()
            response(200, type!!, stream)
        } else {
            val file = ByteArrayOutputStream()
            picture(photo, size ?: LARGE).compress(Bitmap.CompressFormat.JPEG, 85, file)
            response(200, "image/jpeg", file.toByteArray().inputStream())
        }
    } catch (_: IOException) {
        missing()
    } catch (_: SecurityException) {
        missing()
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
        mapOf("Cache-Control" to "private, max-age=86400", "X-Content-Type-Options" to "nosniff"),
        content,
    )

    companion object {
        const val PATH = "/_phone/"
        private const val LARGE = 2048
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
