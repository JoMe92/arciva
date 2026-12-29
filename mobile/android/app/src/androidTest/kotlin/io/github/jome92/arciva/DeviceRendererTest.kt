package io.github.jome92.arciva

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.jome92.arciva.library.DeviceRenderer
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class DeviceRendererTest {
    @Test
    fun renderJpegWithoutChangingTheOriginal() {
        val folder = InstrumentationRegistry.getInstrumentation().targetContext.cacheDir
        val file = File.createTempFile("developed", ".jpg", folder)
        val bitmap = Bitmap.createBitmap(640, 480, Bitmap.Config.ARGB_8888)
        try {
            bitmap.setHasAlpha(false)
            bitmap.eraseColor(Color.rgb(64, 32, 16))
            assertTrue(DeviceRenderer.available)
            assertFalse(DeviceRenderer.write(bitmap, """{"film":{}}""", 300, 90, file))
            assertEquals(0L, file.length())
            assertTrue(DeviceRenderer.write(bitmap, """{"exposure":{"exposure":1}}""", 300, 90, file))
            val image = BitmapFactory.decodeFile(file.path)
            assertEquals(300, image.width)
            assertEquals(225, image.height)
            val color = image.getPixel(30, 30)
            assertTrue(Color.red(color) > 70)
            assertTrue(Color.red(color) > Color.blue(color))
            assertEquals(Color.rgb(64, 32, 16), bitmap.getPixel(30, 30))
            image.recycle()
        } finally {
            bitmap.recycle()
            file.delete()
        }
    }
}
