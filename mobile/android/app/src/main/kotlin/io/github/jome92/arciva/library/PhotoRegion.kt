package io.github.jome92.arciva.library

import java.io.DataInputStream
import java.io.InputStream
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

/** Coordinates in the upright photo, as in the two viewers. */
internal class PhotoRegion private constructor(
    private val x: Double,
    private val y: Double,
    private val width: Double,
    private val height: Double,
    private val photoWidth: Int,
) {
    /** Edges in the encoded JPEG, then the size and orientation for the screen. */
    class Plan(
        val left: Int, val top: Int, val right: Int, val bottom: Int,
        val sample: Int, val width: Int, val height: Int,
        val transpose: Boolean, val mirrorX: Boolean, val mirrorY: Boolean,
    ) {
        fun needsTransform(decodedWidth: Int, decodedHeight: Int) =
            transpose || mirrorX || mirrorY || width != decodedWidth || height != decodedHeight
    }

    fun plan(rawWidth: Int, rawHeight: Int, orientation: Int): Plan? {
        if (rawWidth !in 1..65535 || rawHeight !in 1..65535 || orientation !in 1..8) return null
        // EXIF first exchanges the axes, then reflects in the upright coordinate system.
        val transpose = orientation >= 5
        val mirrorX = orientation == 2 || orientation == 3 || orientation == 6 || orientation == 7
        val mirrorY = orientation == 3 || orientation == 4 || orientation == 7 || orientation == 8
        val across = if (transpose) rawHeight else rawWidth
        val down = if (transpose) rawWidth else rawHeight
        if (photoWidth > across) return null
        val w = (width * photoWidth).roundToInt()
        val h = (height * down * photoWidth / across).roundToInt()
        if (!fits(w, h, MAX_PIXELS)) return null

        // Fractions that came from integer screen pixels must round back to those same edges.
        val left = floor(x * across + 1e-6).toInt()
        val top = floor(y * down + 1e-6).toInt()
        val right = ceil((x + width) * across - 1e-6).toInt().coerceAtMost(across)
        val bottom = ceil((y + height) * down - 1e-6).toInt().coerceAtMost(down)
        val x0 = if (mirrorX) across - right else left
        val y0 = if (mirrorY) down - bottom else top
        val x1 = if (mirrorX) across - left else right
        val y1 = if (mirrorY) down - top else bottom

        // Android samples in powers of two. Bound both bitmaps, including partial last pixels.
        if (x1 <= x0 || y1 <= y0) return null
        var sample = Integer.highestOneBit(across / photoWidth)
        val budget = if (w.toLong() * h > USUAL_PIXELS) MAX_PIXELS else USUAL_PIXELS
        while (!fits((x1 - x0 + sample - 1) / sample, (y1 - y0 + sample - 1) / sample, budget)) sample *= 2
        return if (transpose) Plan(y0, x0, y1, x1, sample, w, h, true, mirrorX, mirrorY)
        else Plan(x0, y0, x1, y1, sample, w, h, false, mirrorX, mirrorY)
    }

    companion object {
        // 16 MiB per ARGB bitmap normally. A 1440 x 3200 screen alone needs 17.6 MiB at 1:1.
        // Allow up to 20 MiB only if the requested output needs it. The viewer trims its margin.
        private const val USUAL_PIXELS = 4L * 1024 * 1024
        private const val MAX_PIXELS = 5L * 1024 * 1024
        private fun fits(width: Int, height: Int, pixels: Long) =
            width in 1..8192 && height in 1..8192 && width.toLong() * height <= pixels

        fun parse(value: String): PhotoRegion? {
            if (value.length > 128) return null
            val parts = value.split(',')
            if (parts.size != 5) return null
            val (x, y, width, height) = parts.take(4).map { it.toDoubleOrNull()?.takeIf(Double::isFinite) ?: return null }
            val pixels = parts.last().toIntOrNull() ?: return null
            if (pixels !in 1..65535 || x < 0 || y < 0 || width <= 0 || height <= 0 ||
                x + width > 1 + 1e-10 || y + height > 1 + 1e-10
            ) return null
            return PhotoRegion(x, y, width, height, pixels)
        }

        /** Progressive JPEG can allocate coefficients for the whole image even for a tiny region. */
        fun isBaseline(source: InputStream): Boolean {
            val data = DataInputStream(source)
            if (data.readUnsignedShort() != 0xffd8) return false
            // Do not search an arbitrarily large or broken file for the first frame.
            repeat(128) {
                if (data.read() != 0xff) return false
                when (val marker = data.read()) {
                    0xc0 -> return data.readUnsignedShort() >= 11 && data.read() == 8
                    in 0xe0..0xef, 0xfe, 0xdb, 0xc4, 0xdd -> {
                        var bytes = data.readUnsignedShort() - 2
                        // Multi-picture JPEGs can carry an HDR gain map. Keep the system preview.
                        if (marker == 0xe2 && bytes >= 4) {
                            if (data.readInt() == 0x4d504600) return false // MPF\0
                            bytes -= 4
                        }
                        if (bytes < 0 || data.skipBytes(bytes) != bytes) return false
                    }
                    else -> return false
                }
            }
            return false
        }
    }
}
