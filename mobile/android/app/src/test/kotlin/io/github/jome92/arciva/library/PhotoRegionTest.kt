package io.github.jome92.arciva.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PhotoRegionTest {
    @Test
    fun mapsAnOffCentreRectangleBackThroughEveryExifOrientation() {
        val expected = listOf(
            listOf(12, 10, 48, 40), listOf(72, 10, 108, 40),
            listOf(72, 40, 108, 70), listOf(12, 40, 48, 70),
            listOf(15, 8, 60, 32), listOf(15, 48, 60, 72),
            listOf(60, 48, 105, 72), listOf(60, 8, 105, 32),
        )
        for (orientation in 1..8) {
            val width = if (orientation < 5) 120 else 80
            val plan = PhotoRegion.parse("0.1,0.125,0.3,0.375,$width")!!.plan(120, 80, orientation)!!
            assertEquals("EXIF $orientation", expected[orientation - 1], listOf(plan.left, plan.top, plan.right, plan.bottom))
            assertEquals(if (orientation < 5) 36 to 30 else 24 to 45, plan.width to plan.height)
            assertEquals(1, plan.sample)
        }
    }

    @Test
    fun keepsExactEdgesAtOneToOneAndSamplesLargeAreasBeforeDecoding() {
        val exact = PhotoRegion.parse("${1931.0 / 11520},0,${1920.0 / 11520},0.125,11520")!!.plan(11520, 8640, 1)!!
        assertEquals(listOf(1931, 0, 3851, 1080), listOf(exact.left, exact.top, exact.right, exact.bottom))
        assertEquals(1920 to 1080, exact.width to exact.height)
        assertEquals(1, exact.sample)

        val small = PhotoRegion.parse("0.1,0.1,0.8,0.8,2880")!!.plan(11520, 8640, 1)!!
        assertEquals(4, small.sample)
        assertEquals(2304 to 1728, small.width to small.height)
        val rounded = PhotoRegion.parse("0,0,0.5,0.5,3800")!!.plan(11521, 8641, 1)!!
        assertEquals(4, rounded.sample)
        assertTrue((rounded.right + 3) / 4 * ((rounded.bottom + 3) / 4) <= 4 * 1024 * 1024)
    }

    @Test
    fun keepsOneToOneOnLargePhonesWithoutGrowingTheBudgetForSmallerRequests() {
        fun plan(width: Int, height: Int, orientation: Int = 1) =
            PhotoRegion.parse("0.25,0.25,${width / 8192.0},${height / 8192.0},8192")!!.plan(8192, 8192, orientation)

        for ((w, h) in listOf(1440 to 3200, 3202 to 1442, 2048 to 2560)) {
            val large = plan(w, h)!!
            assertEquals(1, large.sample)
            assertEquals(w to h, large.width to large.height)
            assertFalse(large.needsTransform(w, h))
            val turned = plan(w, h, 6)!!
            assertEquals(1, turned.sample)
            assertTrue(turned.needsTransform(h, w))
        }
        assertNull(plan(2049, 2560))
        assertNull(plan(1584, 3520)) // A 5% margin on all four sides is too much.
        val small = PhotoRegion.parse("0,0,0.5,0.5,3000")!!.plan(4200, 4200, 1)!!
        assertEquals(2, small.sample) // 2100 x 2100 would fit the larger budget only.
    }

    @Test
    fun refusesInvalidCoordinatesAndUnboundedReplies() {
        for (bad in listOf(
            "", "0,0,1,1", "0,0,1,1,0", "NaN,0,1,1,400", "0,0,1,Infinity,400",
            "-0.1,0,1,1,400", "0,0,0,1,400", "0,0,1,-1,400", "0.5,0,0.51,1,400", "0,0,1,1,2147483647",
        )) assertNull(bad, PhotoRegion.parse(bad))
        val whole = PhotoRegion.parse("0,0,1,1,65535")!!
        assertNull(whole.plan(65535, 65535, 1))
        assertNull(whole.plan(65535, 1, 1))
        assertNull(whole.plan(400, 400, 1))
        val tiny = PhotoRegion.parse("0,0,0.001,1,100")!!
        assertNull(tiny.plan(100, 100, 1))
        assertNull(tiny.plan(100, 100, 9))
    }

    @Test
    fun skipsMetadataAndRefusesProgressiveOrDisguisedFiles() {
        fun jpeg(marker: Int) = byteArrayOf(
            -1, -40, -1, -31, 0, 5, 1, 2, 3, -1, marker.toByte(), 0, 17, 8,
        ).inputStream()
        assertTrue(PhotoRegion.isBaseline(jpeg(0xc0)))
        assertFalse(PhotoRegion.isBaseline(jpeg(0xc2)))
        val multi = byteArrayOf(-1, -40, -1, -30, 0, 6, 77, 80, 70, 0, -1, -64, 0, 17, 8)
        assertFalse(PhotoRegion.isBaseline(multi.inputStream()))
        assertFalse(PhotoRegion.isBaseline("not a jpeg".byteInputStream()))
    }
}
