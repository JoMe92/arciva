package io.github.jome92.arciva.backup

import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CameraDateTest {
    private fun dateOf(vararg tags: Pair<String, String>, zone: String = "Europe/Berlin") =
        CameraDate.of(tags.toMap()::get, ZoneId.of(zone))?.let { LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(it), ZoneId.of(zone)).toString() }

    @Test
    fun `the day is that on the clock of the camera, in every time zone`() {
        for (zone in listOf("Pacific/Auckland", "UTC", "America/Los_Angeles")) {
            assertEquals("2026-12-20T23:59:30", dateOf("DateTimeOriginal" to "2026:12:20 23:59:30", zone = zone))
            assertEquals("2026-12-20T00:00:10", dateOf("DateTimeOriginal" to "2026:12:20 00:00:10", zone = zone))
        }
    }

    @Test
    fun `the first date that is one counts, as on the server`() {
        val change = "DateTime" to "2027:01:01 10:00:00"
        assertEquals("2026-12-20T10:00", dateOf("DateTimeDigitized" to "2026:12:20 10:00:00", change))
        assertEquals("2027-01-01T10:00", dateOf("DateTimeOriginal" to "0000:00:00 00:00:00", "DateTimeDigitized" to "    :  :     :  :  ", change))
        assertNull(dateOf("DateTimeOriginal" to ""))
        assertNull(dateOf())
    }

    @Test
    fun `an hour that the change to summer time leaves out is still the same day`() {
        assertEquals("2026-03-29T03:30", dateOf("DateTimeOriginal" to "2026:03:29 02:30:00"))
    }
}
