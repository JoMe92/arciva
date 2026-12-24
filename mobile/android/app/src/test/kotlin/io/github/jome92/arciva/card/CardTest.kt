package io.github.jome92.arciva.card

import io.github.jome92.arciva.backup.ImportFolder
import io.github.jome92.arciva.backup.PhoneMedia
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CardTest {
    @Test
    fun onlyPhotosAndVideosAreImported() {
        assertEquals("image/x-fuji-raf", MediaKinds.typeOf("DSCF0001.RAF"))
        assertEquals("image/x-raw", MediaKinds.typeOf("IMG_1.CR3"))
        assertEquals("video/quicktime", MediaKinds.typeOf("clip.MOV"))
        for (name in listOf("INDEX.BDM", "photo.jpg.xmp", "._DSCF0001.RAF", "jpg", "")) {
            assertNull(name, MediaKinds.typeOf(name))
        }
    }

    @Test
    fun theFolderHasTheNameOfTheProject() {
        assertEquals("DCIM/Arciva/Müllers Hochzeit 5.6.", PhoneCopies.folder("Müllers Hochzeit 5.6./").plus("."))
        assertEquals("DCIM/Arciva/a  b", PhoneCopies.folder("../a/\\b"))
        assertEquals("DCIM/Arciva/Import", PhoneCopies.folder("..."))
    }

    @Test
    fun copiesFindTheirProject() {
        val imports = listOf(ImportFolder("DCIM/Arciva/Party", "me", "7", null))
        assertEquals("7", PhoneMedia.importOf("DCIM/Arciva/Party/100_FUJI", imports)?.project)
        assertNull(PhoneMedia.importOf("DCIM/Arciva/Party 2", imports))
        assertNull(PhoneMedia.importOf(null, imports))
    }
}
