package io.github.jome92.arciva.library

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Canvas
import android.graphics.ColorSpace
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.media.ExifInterface
import android.os.Build
import android.os.ParcelFileDescriptor
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream

/** No retained decoder, bitmap or file. The WebView receives only the upright rectangle. */
internal object RegionDecoder {
    // Older Android versions may copy the compressed input when opening a region decoder.
    const val MAX_BYTES = 64L * 1024 * 1024

    @Suppress("DEPRECATION")
    private fun open(file: ParcelFileDescriptor): BitmapRegionDecoder? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) BitmapRegionDecoder.newInstance(file)
        else BitmapRegionDecoder.newInstance(file.fileDescriptor, false)

    // A replacement WebView can already be active while the old one is finishing a decode.
    @Synchronized
    fun read(file: ParcelFileDescriptor, region: PhotoRegion, current: () -> Boolean): InputStream? =
        ParcelFileDescriptor.AutoCloseInputStream(file).use { input ->
            if (!current() || file.statSize !in 1..MAX_BYTES || !PhotoRegion.isBaseline(input.buffered())) return null
            input.channel.position(0)
            val exif = ExifInterface(input.fd)
            val orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_UNDEFINED)
                .let { if (it == ExifInterface.ORIENTATION_UNDEFINED) ExifInterface.ORIENTATION_NORMAL else it }
            input.channel.position(0)
            if (!current()) return null
            val decoder = open(file) ?: return null
            val plan: PhotoRegion.Plan
            val picture = try {
                plan = region.plan(decoder.width, decoder.height, orientation) ?: return null
                val options = BitmapFactory.Options().apply {
                    inSampleSize = plan.sample
                    inPreferredConfig = Bitmap.Config.ARGB_8888
                    inPreferredColorSpace = ColorSpace.get(ColorSpace.Named.SRGB)
                }
                decoder.decodeRegion(Rect(plan.left, plan.top, plan.right, plan.bottom), options) ?: return null
            } finally {
                decoder.recycle()
            }
            // At 1:1 an ordinary JPEG needs no copy. After a transform, release the decoded
            // pixels before allocating the JPEG buffer.
            val upright = if (plan.needsTransform(picture.width, picture.height)) {
                try {
                    if (!current()) return null
                    upright(picture, plan)
                } finally {
                    picture.recycle()
                }
            } else {
                picture
            }
            try {
                if (!current()) return null
                val bytes = Jpeg()
                if (upright.compress(Bitmap.CompressFormat.JPEG, 95, bytes)) bytes.stream() else null
            } finally {
                upright.recycle()
            }
        }

    /** Apply both reflections and the exchange of axes in one draw, including any final scaling. */
    private fun upright(picture: Bitmap, plan: PhotoRegion.Plan): Bitmap {
        val width = plan.width.toFloat()
        val height = plan.height.toFloat()
        val result = Bitmap.createBitmap(plan.width, plan.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(result)
        if (plan.mirrorX) canvas.scale(-1f, 1f, width / 2, 0f)
        if (plan.mirrorY) canvas.scale(1f, -1f, 0f, height / 2)
        val target = if (plan.transpose) {
            canvas.rotate(90f)
            canvas.scale(1f, -1f)
            RectF(0f, 0f, height, width)
        } else {
            RectF(0f, 0f, width, height)
        }
        canvas.drawBitmap(picture, null, target, Paint(Paint.FILTER_BITMAP_FLAG))
        return result
    }

    /** The response can own this buffer, avoiding a second copy of the encoded pixels. */
    private class Jpeg : ByteArrayOutputStream() {
        fun stream() = ByteArrayInputStream(buf, 0, count)
    }
}
