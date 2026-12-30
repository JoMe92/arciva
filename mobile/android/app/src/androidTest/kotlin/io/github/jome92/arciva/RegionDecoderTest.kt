package io.github.jome92.arciva

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.ParcelFileDescriptor
import androidx.exifinterface.media.ExifInterface
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.jome92.arciva.library.PhotoRegion
import io.github.jome92.arciva.library.RegionDecoder
import java.io.File
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class RegionDecoderTest {
    @Test
    fun cutsAndTurnsTheSameCornersAsTheUprightPreview() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val file = File.createTempFile("zoom", ".jpg", context.cacheDir)
        try {
            val colors = listOf(Color.RED, Color.GREEN, Color.BLUE, Color.YELLOW)
            val photo = Bitmap.createBitmap(320, 240, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(photo)
            for ((index, color) in colors.withIndex()) {
                val x = 160f * (index % 2)
                val y = 120f * (index / 2)
                canvas.drawRect(x, y, x + 160, y + 120, Paint().apply { this.color = color })
            }
            file.outputStream().use { assertTrue(photo.compress(Bitmap.CompressFormat.JPEG, 95, it)) }
            photo.recycle()

            fun open() = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
            val corners = listOf("0123", "1032", "3210", "2301", "0213", "2031", "3120", "1302")
            for (orientation in 1..8) {
                ExifInterface(file).apply {
                    setAttribute(ExifInterface.TAG_ORIENTATION, orientation.toString())
                    saveAttributes()
                }
                val width = if (orientation < 5) 320 else 240
                val part = PhotoRegion.parse("0,0,0.75,0.75,$width")!!
                val bytes = RegionDecoder.read(open(), part) { true }!!
                val picture = bytes.use { BitmapFactory.decodeStream(it) }!!
                assertEquals(if (orientation < 5) 240 to 180 else 180 to 240, picture.width to picture.height)
                val pixels = listOf(20, picture.height - 20).flatMap { y ->
                    listOf(picture.getPixel(20, y), picture.getPixel(picture.width - 20, y))
                }
                for ((i, pixel) in pixels.withIndex()) {
                    val expected = colors[corners[orientation - 1][i].digitToInt()]
                    for (channel in listOf<(Int) -> Int>(Color::red, Color::green, Color::blue)) {
                        assertTrue("EXIF $orientation, corner $i", abs(channel(expected) - channel(pixel)) < 15)
                    }
                }
                picture.recycle()
            }
            val part = PhotoRegion.parse("0,0,0.5,0.5,240")!!
            var checks = 0
            assertNull(RegionDecoder.read(open(), part) { ++checks <= 2 })
        } finally {
            file.delete()
        }
    }
}
