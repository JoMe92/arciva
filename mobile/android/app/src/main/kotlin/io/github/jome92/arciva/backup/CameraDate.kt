package io.github.jome92.arciva.backup

import android.media.ExifInterface
import java.time.DateTimeException
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** When a photo was taken, as `capture_date` in `imaging.py` finds it. */
object CameraDate {
    /** From the time the camera noted to dates that programs may have written. */
    private val TAGS = listOf(ExifInterface.TAG_DATETIME_ORIGINAL, ExifInterface.TAG_DATETIME_DIGITIZED, ExifInterface.TAG_DATETIME)
    private val FORM = DateTimeFormatter.ofPattern("uuuu:MM:dd HH:mm:ss", Locale.ROOT)

    /** In milliseconds. The clock of the camera counts as that of this phone, so the day stays the same. */
    fun of(read: (String) -> String?, zone: ZoneId = ZoneId.systemDefault()): Long? = TAGS.firstNotNullOfOrNull { tag ->
        try {
            read(tag)?.trim()?.let { LocalDateTime.parse(it, FORM).atZone(zone).toInstant().toEpochMilli() }
        } catch (_: DateTimeException) {
            // Cameras without a date write zeros or spaces.
            null
        }
    }
}
