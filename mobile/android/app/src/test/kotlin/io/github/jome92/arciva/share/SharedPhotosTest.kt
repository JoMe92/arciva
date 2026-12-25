package io.github.jome92.arciva.share

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SharedPhotosTest {
    private val own = "io.github.jome92.arciva"

    private fun isForeign(scheme: String?, authority: String?) = SharedPhotos.isForeign(scheme, authority, own)

    @Test
    fun takesWhatOtherAppsOffer() {
        assertTrue(isForeign("content", "media"))
        assertTrue(isForeign("content", "com.google.android.apps.photos.contentprovider"))
        assertTrue(isForeign("content", "io.github.jome92.arcivaother"))
    }

    @Test
    fun takesNoFilesThatOnlyArcivaCanRead() {
        assertFalse(isForeign("file", ""))
        assertFalse(isForeign("content", "$own.files"))
        assertFalse(isForeign("content", "10@$own.files"))
        assertFalse(isForeign("content", own))
        assertFalse(isForeign("content", null))
        assertFalse(isForeign(null, "media"))
    }

    @Test
    fun knowsTheTypeFromTheKey() {
        assertEquals("image/jpeg", SharedPhotos.typeOf("1766600000000-0000.image.jpeg"))
        assertEquals("image/x-adobe-dng", SharedPhotos.typeOf("1766600000000-0001.image.x-adobe-dng"))
        assertEquals("video/vnd.dlna.mpeg-tts", SharedPhotos.typeOf("1-0001.video.vnd.dlna.mpeg-tts"))
    }
}
