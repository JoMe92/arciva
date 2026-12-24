package io.github.jome92.arciva

import org.junit.Assert.assertEquals
import org.junit.Test

class FilesPluginTest {
    @Test
    fun namesStayInTheirFolder() {
        assertEquals("passwd", FilesPlugin.fileName("../../etc/passwd"))
        assertEquals("a.jpg", FilesPlugin.fileName("C:\\photos\\a.jpg"))
        assertEquals("file", FilesPlugin.fileName(".."))
        assertEquals("Hafen 1.jpg", FilesPlugin.fileName("Hafen: 1?.jpg"))
    }

    @Test
    fun picturesAndFilmsGoIntoTheGallery() {
        assertEquals("Pictures", FilesPlugin.directory("image/jpeg"))
        assertEquals("Movies", FilesPlugin.directory("video/mp4"))
        assertEquals("Download", FilesPlugin.directory("application/pdf"))
    }

    @Test
    fun appsAreFoundByTheCommonType() {
        assertEquals("text/plain", FilesPlugin.commonType(emptyList()))
        assertEquals("image/jpeg", FilesPlugin.commonType(listOf("image/jpeg", "image/jpeg")))
        assertEquals("image/*", FilesPlugin.commonType(listOf("image/jpeg", "image/png")))
        assertEquals("*/*", FilesPlugin.commonType(listOf("image/jpeg", "application/pdf")))
    }
}
