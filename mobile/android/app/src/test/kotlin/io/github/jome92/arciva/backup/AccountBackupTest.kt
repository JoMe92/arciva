package io.github.jome92.arciva.backup

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** What the interface hears about files, with two accounts on one phone. */
class AccountBackupTest {
    private val stored = Preferences()
    private val settings = BackupSettings(stored) { "https://arciva.example" }
    private val logs = mapOf("first" to Log(), "second" to Log())
    private val asked = mutableListOf<String>()

    private val done = GalleryPhoto("done.jpg")
    private val broken = GalleryPhoto("broken.jpg")
    private val large = GalleryPhoto("large.mp4")
    private val waits = GalleryPhoto("waits.jpg")
    private val copied = GalleryPhoto("card.jpg", "card", folder = "DCIM/Arciva/Card")
    private val photos = listOf(done, broken, large, waits, copied)
    private val rule = Rule("r", null, "7", "Party", mobileData = false, from = null)

    init {
        settings.connect("first", listOf(rule))
        settings.addImport("first", "DCIM/Arciva/Card", "9", "Card", isCard = true)
        logs.getValue("first").run {
            keepChecksum(done, Checksum("1", 1))
            finish(done, "7")
            fail(broken, "Not a photo.", tooLarge = false)
            fail(large, "The file is larger than 1 MB.", tooLarge = true)
            keepGone("7")
        }
    }

    private fun seenBy(account: String?) = AccountBackup(
        settings, account, photos, permitted = true,
        picked = {
            asked += it
            if (it == "first") listOf(Queued(Photo("picked.jpg", ByteArray(1)), null, "7", "Party", false, asked = true)) else emptyList()
        },
        logs = {
            asked += it
            logs.getValue(it)
        },
    )

    private fun BackupCount.names() = (failed.map { it.first } + tooLarge).map(SourceFile::name)

    @Test
    fun `the first account sees its counts and failed files`() {
        val backup = seenBy("first")
        assertEquals(6, backup.all.photos)
        assertEquals(1, backup.all.done)
        assertEquals(3, backup.all.waiting)
        assertEquals(listOf("broken.jpg", "large.mp4"), backup.all.names())
        assertEquals(1, backup.of(rule).done)
        assertTrue(backup.isGone("7"))
        assertEquals(listOf("broken.jpg", "large.mp4", "waits.jpg", "card.jpg", "picked.jpg"), backup.missing.map { it.first.name })
        assertEquals(listOf(done), backup.backedUp)
    }

    @Test
    fun `the second account sees no counts and no files of the first one`() {
        val backup = seenBy("second")
        assertEquals("only its own log and files are read", setOf("second"), asked.toSet())
        // The albums are on offer, and nothing in them was sent for this account.
        for (count in listOf(backup.all, backup.of(backup.seen.rules.single()))) {
            assertEquals(listOf(0, 4), listOf(count.done, count.waiting))
            assertTrue(count.names().isEmpty())
            assertEquals(0, count.lastAt)
        }
        assertTrue(backup.entries.isEmpty())
        assertFalse(backup.isGone("7"))
        assertTrue(backup.missing.isEmpty())
        assertTrue(backup.backedUp.isEmpty())
        assertTrue("the import of the first one", backup.queue.files.none { it.name == "card.jpg" || it.project != null })
    }

    @Test
    fun `also not after it has turned the backup on`() {
        settings.connect("second")
        val second = seenBy("second")
        assertEquals(listOf(0, 4), listOf(second.all.done, second.all.waiting))
        assertTrue(second.all.names().isEmpty())
        assertTrue(second.missing.all { (file, entry) -> entry == null && file.project == null })
        assertTrue(second.backedUp.isEmpty())
        // The first one still sees its own counts, but nothing can be deleted while its backup is off.
        val first = seenBy("first")
        assertEquals(listOf("broken.jpg", "large.mp4"), first.all.names())
        assertEquals(1, first.all.done)
        assertTrue(first.missing.isEmpty() && first.backedUp.isEmpty())
    }

    @Test
    fun `nobody who is logged out sees anything`() {
        val backup = seenBy(null)
        assertTrue(asked.isEmpty())
        assertEquals(listOf(0, 0), listOf(backup.all.photos, backup.all.done))
        assertTrue(backup.seen.rules.isEmpty() && backup.missing.isEmpty() && backup.backedUp.isEmpty())
    }
}
