package io.github.jome92.arciva.card

import io.github.jome92.arciva.backup.BackupQueue
import io.github.jome92.arciva.backup.ImportFolder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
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
        assertEquals("DCIM/Arciva/Müllers Hochzeit 5.6.", CardImport.folder("Müllers Hochzeit 5.6./").plus("."))
        assertEquals("DCIM/Arciva/a  b", CardImport.folder("../a/\\b"))
        assertEquals("DCIM/Arciva/Import", CardImport.folder("..."))
    }

    /** Android offers the storage of the phone in the same list as cards and drives. */
    @Test
    fun onlyACardOrDriveCanBeOfACamera() {
        val storage = "com.android.externalstorage.documents"
        for (id in listOf("1A2B-3C4D:", "1A2B-3C4D:DCIM", "1A2B-3C4D:DCIM/100_FUJI", "5f0c7f6e-1b8e:Photos/2024")) {
            assertTrue(id, Card.isRemovable(storage, id))
        }
        for (id in listOf("primary:", "primary:DCIM/100_FUJI", "primary:ArcivaCard", "home:Scans", "1A2B-3C4D:DCIM/Camera", "1A2B-3C4D:DCIM/Screenshots", "1A2B-3C4D:Pictures/screenshots/2024", "downloads")) {
            assertFalse(id, Card.isRemovable(storage, id))
        }
        // Other apps, such as a cloud.
        assertFalse(Card.isRemovable("com.android.providers.downloads.documents", "1A2B-3C4D:DCIM"))
        assertFalse(Card.isRemovable(null, "1A2B-3C4D:DCIM"))
    }

    /** What Android 15 says about these names, see `copiesEachRawFormat` in `AppTest` for the rest. */
    @Test
    fun onlyFilesThatAndroidKnowsGoIntoTheGallery() {
        val folder = "DCIM/Arciva/Trip/100CANON"
        val besides = "Documents/Arciva/Trip/100CANON"
        assertEquals(
            listOf(PhonePlace(folder, "image/x-canon-cr2"), PhonePlace(besides, PhonePlace.UNKNOWN)),
            PhonePlace.of("A.CR2", "image/x-canon-cr2", folder, "image/x-canon-cr2"),
        )
        assertEquals(listOf(PhonePlace(besides, PhonePlace.UNKNOWN)), PhonePlace.of("A.CR3", "image/x-raw", folder, null))
        // Not a photo for Android, but any other type would change the name.
        assertEquals(
            listOf(PhonePlace(besides, "application/x-director")),
            PhonePlace.of("A.DCR", "image/x-raw", folder, "application/x-director"),
        )
    }

    @Test
    fun knowsTheNamesThatAndroidGives() {
        for (name in listOf("IMG_1.CR3", "img_1.cr3", "IMG_1 (1).CR3", "IMG_1 (12).CR3")) assertTrue(name, PhonePlace.isNameOf(name, "IMG_1.CR3"))
        for (name in listOf("IMG_1.JPG", "IMG_11.CR3", "IMG_1 ().CR3", "IMG_1 (a).CR3", "IMG_1 (1).JPG", "")) {
            assertFalse(name, PhonePlace.isNameOf(name, "IMG_1.CR3"))
        }
    }

    /** The JPEG and the RAW file of one photo are one pair, wherever Android wants them. */
    @Test
    fun filesBesidesTheGalleryBelongToTheSameImport() {
        val imports = listOf(ImportFolder("DCIM/Arciva/Trip", "me", "7", null))
        val folder = BackupQueue.folderOf("Documents/Arciva/Trip/100CANON")
        assertEquals("DCIM/Arciva/Trip/100CANON", folder)
        assertEquals("7", BackupQueue.importOf(folder, imports)?.project)
        for (other in listOf("Documents/Arciva 2/Trip", "Documents/Trip", "DCIM/Arciva/Trip", "DCIM/Camera")) {
            assertEquals(other, BackupQueue.folderOf(other))
        }
    }

    @Test
    fun copiesFindTheirProject() {
        val imports = listOf(ImportFolder("DCIM/Arciva/Party", "me", "7", null))
        assertEquals("7", BackupQueue.importOf("DCIM/Arciva/Party/100_FUJI", imports)?.project)
        assertNull(BackupQueue.importOf("DCIM/Arciva/Party 2", imports))
        assertNull(BackupQueue.importOf(null, imports))
    }
}
