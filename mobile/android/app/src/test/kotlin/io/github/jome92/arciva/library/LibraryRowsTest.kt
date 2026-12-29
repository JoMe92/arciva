package io.github.jome92.arciva.library

import io.github.jome92.arciva.backup.GalleryState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LibraryRowsTest {
    private fun photo(id: String, state: String = PhotoRow.HERE, sha256: String? = "s", rule: String? = null) =
        PhotoRow(id, state, "$id.jpg", "image/jpeg", 10, 4, 3, 1, 2, "album", null, rule, sha256)

    @Test
    fun `the newer mark wins, and nothing that only one says is lost`() {
        val old = MarkRow(rating = 5, label = "Red", flag = null, edits = "{\"a\":1}", addedAt = 1, updatedAt = 10)
        val new = MarkRow(rating = 2, label = null, flag = "picked", edits = null, addedAt = 3, updatedAt = 20)
        val expected = MarkRow(2, "Red", "picked", "{\"a\":1}", 1, 20)
        assertEquals(expected, MarkRow.merge(old, new))
        assertEquals(expected, MarkRow.merge(new, old))
        assertEquals(old, MarkRow.merge(old, MarkRow(null, null, null, null, null, null)))
    }

    @Test
    fun `an edit does not make old stars newer`() {
        val edited = MarkRow(rating = 5, label = null, flag = null, edits = "{\"a\":1}", addedAt = 1, updatedAt = 60, markedAt = 10)
        val marked = MarkRow(rating = 2, label = "Red", flag = null, edits = "{\"a\":2}", addedAt = 1, updatedAt = 30, markedAt = 30)
        val expected = MarkRow(2, "Red", null, "{\"a\":1}", 1, 60, 10)
        assertEquals(expected, MarkRow.merge(edited, marked))
        assertEquals(expected, MarkRow.merge(marked, edited))
    }

    @Test
    fun `two rows of one photo`() {
        val kept = photo("a", PhotoRow.GONE).copy(onServer = true)
        val merged = PhotoRow.merge(kept, photo("b", rule = "r"))
        assertEquals(listOf("a", PhotoRow.HERE, "b.jpg", "r", true), merged.run { listOf(id, state, name, rule, onServer) })
        // What the server said counts for the content.
        assertEquals(PhotoRow.TRASHED, PhotoRow.merge(photo("a", PhotoRow.TRASHED), photo("b")).state)
        assertEquals(PhotoRow.REMOVED, PhotoRow.merge(photo("a"), photo("b", PhotoRow.REMOVED)).state)
        // The file has its old content again.
        val back = PhotoRow.merge(photo("a", PhotoRow.OLD).copy(replacedBy = "c"), photo("b"))
        assertEquals(PhotoRow.HERE to null, back.state to back.replacedBy)
        assertNull(PhotoRow.merge(photo("a", PhotoRow.OLD).copy(replacedBy = "b"), photo("b", PhotoRow.OLD)).replacedBy)
    }

    @Test
    fun `marks in the words of the server`() {
        // Edited later, which says nothing about the marks.
        val row = MarkRow(4, "red", "picked", null, 0, 1_766_700_000_000, 1_766_600_000_000)
        assertEquals(Marks(4, "Red", "picked", "2025-12-24T18:13:20Z"), Marks.of(row))
        // What was never set would clear what the server has.
        assertEquals(Marks(4, null, null, "2025-12-24T18:13:20Z"), Marks.of(row.copy(label = null, flag = null)))
        assertEquals(Marks(0, null, "rejected", "2025-12-24T18:13:20Z"), Marks.of(row.copy(rating = 0, label = null, flag = "rejected")))
        assertNull(Marks.of(MarkRow(0, "None", "none", "{}", 1, 1)))
        // A server that refused them would refuse the photo as well.
        assertEquals(Marks(null, null, "rejected", "1970-01-01T00:00:00Z"), Marks.of(MarkRow(9, "pink", "rejected", null, null, null)))
    }

    @Test
    fun `the album says the kind`() {
        assertEquals("screenshot", GalleryKind.of("Pictures/Screenshots", "Screenshots"))
        assertEquals("screenshot", GalleryKind.of("Screenshot_20261226.png"))
        assertEquals("received", GalleryKind.of("Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Images", "WhatsApp Images"))
        assertEquals("received", GalleryKind.of("Download", "Download"))
        assertNull(GalleryKind.of("DCIM/Camera", "Camera"))
        assertNull(GalleryKind.of("PXL_20261226.jpg"))
    }

    @Test
    fun `the path says the drive on old phones`() {
        assertEquals("external_primary", GalleryState.volumeOf("/storage/emulated/0/DCIM/a.jpg"))
        assertEquals("1a2b-3c4d", GalleryState.volumeOf("/storage/1A2B-3C4D/DCIM/a.jpg"))
        assertEquals("external_primary", GalleryState.volumeOf(null))
    }

    @Test
    fun `only statements that change photos or their files can change what is removed`() {
        for (sql in listOf(
            "UPDATE photos SET state = 'removed'", "update or ignore\n photos SET scope = ''", "INSERT INTO places (photo) VALUES (1)",
            "INSERT OR REPLACE INTO photos SELECT 1", "WITH a AS (SELECT 1) DELETE FROM places", "DELETE  FROM \"photos\"", "REPLACE INTO main.photos VALUES (1)",
        )) assertTrue(sql, LibraryStore.changesPhotos(sql))
        for (sql in listOf(
            "UPDATE inProjects SET rating = 1 WHERE photo IN (SELECT id FROM photos)", "SELECT * FROM photos JOIN places",
            "INSERT INTO inProjects (photo) SELECT id FROM photos", "DELETE FROM changes WHERE photo IN (SELECT id FROM photos)",
        )) assertFalse(sql, LibraryStore.changesPhotos(sql))
    }
}
