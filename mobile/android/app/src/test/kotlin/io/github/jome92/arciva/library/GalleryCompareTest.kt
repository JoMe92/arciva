package io.github.jome92.arciva.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** A gallery and the rows of the library. `refresh` writes like `LibraryStore`. */
class GalleryCompareTest {
    private val gallery = mutableListOf<GalleryItem>()
    private var photos = mapOf<String, PhotoRow>()
    private var places = mapOf<Spot, PlaceRow>()
    private val contents = mutableMapOf<String, String>()
    private var number = 0

    private fun file(
        id: Long, name: String = "$id.jpg", size: Long = 1_000 + id, version: String = "$size-1", taken: Long = id * 1_000,
        volume: String = MAIN, folder: String = "DCIM/Camera", rule: String? = "r", sha256: String? = null, assetId: String? = null, isDated: Boolean = true,
    ) = GalleryItem(
        "$volume/$id", Spot(volume, id), folder, name, "image/jpeg", size, version, taken, 5, 40, 30, "7", null, rule, sha256, assetId, isDated,
    )

    /** `contents` are the files that can be read. Returns the last plan. */
    private fun refresh(
        complete: Boolean = true, stable: Boolean = true, volumes: Set<String> = setOf(MAIN), reads: Boolean = true,
        taken: Set<String> = emptySet(),
    ): GalleryPlan {
        val sums = mutableMapOf<String, String>()
        while (true) {
            val plan = GalleryCompare(
                gallery, photos.values.toList(), places.values.toList(), GalleryView(complete, stable, volumes), sums, taken,
            ) { "new-${++number}" }.plan()
            if (reads && plan.unread.isNotEmpty()) {
                plan.unread.forEach { sums[it.key] = contents[it.key].orEmpty() }
                continue
            }
            photos = photos + (plan.newPhotos + plan.changedPhotos).associateBy(PhotoRow::id)
            places = places - plan.deadPlaces.toSet() + plan.newPlaces.associateBy(PlaceRow::spot)
            return plan
        }
    }

    private fun counts(plan: GalleryPlan) = listOf(plan.added, plan.gone, plan.back, plan.replaced)
    private fun GalleryPlan.expect(added: Int = 0, gone: Int = 0, back: Int = 0, replaced: Int = 0) =
        assertEquals("added, gone, back, replaced", listOf(added, gone, back, replaced), counts(this))

    private fun idAt(id: Long, volume: String = MAIN) = places[Spot(volume, id)]?.photo
    private fun know(id: String, sha256: String) { photos = photos + (id to photos.getValue(id).copy(sha256 = sha256)) }

    @Test
    fun `after a deletion, only photos without any file are gone`() {
        val card = Spot("card", 1)
        val files = mapOf("one" to listOf(Spot(MAIN, 1)), "two" to listOf(Spot(MAIN, 2)), "twice" to listOf(Spot(MAIN, 3), card))
        assertEquals(files.keys, photosWithoutFile(files, emptyList()))
        // Android has moved only some of the files.
        assertEquals(setOf("one"), photosWithoutFile(files, listOf(Spot(MAIN, 2), card)))
        assertEquals(emptySet<String>(), photosWithoutFile(files, files.values.flatten()))
        // Android does not answer.
        assertEquals(emptySet<String>(), photosWithoutFile(files, null))
    }

    @Test
    fun `new photos of the rules get a row, once`() {
        gallery += listOf(file(1), file(2), file(3, rule = null))
        refresh().expect(added = 2)
        assertEquals(setOf(1L, 2L), places.keys.map { it.mediaId }.toSet())
        assertTrue(refresh().isEmpty)
    }

    @Test
    fun `a photo that this phone has sent keeps the ID of the server`() {
        gallery += listOf(file(1, sha256 = "s", assetId = "asset"), file(2, sha256 = "t", assetId = "foreign"))
        refresh(taken = setOf("foreign")).expect(added = 2)
        assertEquals("asset", idAt(1))
        assertTrue(photos.getValue("asset").onServer)
        // The rows of another account stay as they are.
        assertTrue(photos.getValue(idAt(2)!!).run { id != "foreign" && !onServer })
    }

    @Test
    fun `a date that was read in the file stays until the file changes`() {
        gallery += listOf(file(1, isDated = false), file(2))
        refresh()
        assertEquals(listOf(false, null), listOf(1L, 2L).map { places.getValue(Spot(MAIN, it)).isRead })
        val id = idAt(1)!!
        val spot = Spot(MAIN, 1)
        // As `keepDates` does it.
        photos = photos + (id to photos.getValue(id).copy(taken = 77))
        places = places + (spot to places.getValue(spot).copy(isRead = true))
        assertTrue(refresh().isEmpty)
        assertEquals(77, photos.getValue(id).taken)
        // The gallery still knows it by the date of the file.
        assertEquals(1_000, places.getValue(spot).taken)
        gallery[0] = file(1, version = "changed", isDated = false)
        refresh()
        assertEquals(false, places.getValue(spot).isRead)
    }

    @Test
    fun `rows from before learn whether their date has to be read`() {
        gallery += listOf(file(1, isDated = false), file(2))
        refresh()
        places = places.mapValues { it.value.copy(isRead = null) }
        // Only what is needed is written, as others wait meanwhile.
        assertEquals(1, refresh().newPlaces.size)
        assertEquals(listOf(false, null), listOf(1L, 2L).map { places.getValue(Spot(MAIN, it)).isRead })
        assertTrue(refresh().isEmpty)
    }

    @Test
    fun `a photo is gone and comes back`() {
        gallery += listOf(file(1), file(2))
        refresh()
        val id = idAt(1)!!
        val file = gallery.removeAt(0)
        refresh().expect(gone = 1)
        assertEquals(PhotoRow.GONE, photos.getValue(id).state)
        gallery += file
        refresh().expect(back = 1)
        assertEquals(id to PhotoRow.HERE, idAt(1) to photos.getValue(id).state)
    }

    @Test
    fun `a photo that the user has removed stays removed, also if its file was gone`() {
        gallery += listOf(file(1), file(2))
        refresh()
        val id = idAt(1)!!
        photos = photos + (id to photos.getValue(id).copy(state = PhotoRow.REMOVED))
        refresh().expect()
        assertEquals(id to PhotoRow.REMOVED, idAt(1) to photos.getValue(id).state)
        // Restored from the trash of the phone, first as the same file and then with another ID.
        gallery.removeAt(0)
        for (restored in listOf(file(1), file(9, name = "1.jpg", size = 1_001, taken = 1_000))) {
            gallery.removeAll { it.name == restored.name }
            refresh().expect()
            assertEquals(PhotoRow.REMOVED, photos.getValue(id).state)
            gallery += restored
            refresh().expect()
            assertEquals(id to PhotoRow.REMOVED, idAt(restored.spot.mediaId) to photos.getValue(id).state)
        }
    }

    @Test
    fun `nothing is gone while the gallery does not tell everything`() {
        gallery += listOf(file(1), file(2, volume = CARD))
        refresh(volumes = setOf(MAIN, CARD)).expect(added = 2)
        gallery.clear()
        refresh(complete = false).expect()
        refresh(stable = false).expect()
        // The card is not there, so only the other one is gone.
        refresh().expect(gone = 1)
        assertEquals(PhotoRow.HERE, photos.getValue(idAt(2, CARD)!!).state)
    }

    @Test
    fun `finds photos again after Android has given new IDs to all`() {
        gallery += (1L..5L).map { file(it) }
        refresh()
        val before = (1L..5L).map { idAt(it) }
        val old = gallery.toList()
        gallery.clear()
        // Also IDs that another photo had before.
        gallery += old.mapIndexed { index, it -> file(5L - index, it.name, it.size, it.version, it.taken) }
        refresh().expect()
        assertEquals(before, (5L downTo 1L).map { idAt(it) })
    }

    @Test
    fun `finds a photo by its checksum if nothing else is the same`() {
        gallery += listOf(file(1), file(2))
        refresh()
        val id = idAt(1)!!
        know(id, "content")
        gallery[0] = file(9, name = "copy.jpg", size = 1_001, version = "1001-77", taken = 5, volume = CARD)
        contents["$CARD/9"] = "content"
        val all = setOf(MAIN, CARD)
        // Not read yet: nothing is said about it, and no second row is made.
        val waiting = refresh(volumes = all, reads = false)
        waiting.expect()
        assertEquals(listOf("copy.jpg"), waiting.unread.map { it.name })
        refresh(volumes = all).expect()
        assertEquals(id, idAt(9, CARD))
        assertNull("the old place is dead", idAt(1))
    }

    @Test
    fun `reads only files that may be a missing photo`() {
        gallery += listOf(file(1), file(2))
        refresh()
        know(idAt(1)!!, "content")
        gallery[0] = file(8, size = 77)
        val plan = refresh(reads = false)
        assertTrue(plan.unread.isEmpty())
        plan.expect(added = 1, gone = 1)
    }

    @Test
    fun `another content is another photo`() {
        gallery += file(1)
        refresh()
        val id = idAt(1)!!
        gallery[0] = file(1, size = 5_000, version = "5000-2")
        refresh().expect(replaced = 1)
        val next = idAt(1)!!
        assertTrue(next != id)
        assertEquals(PhotoRow.OLD to next, photos.getValue(id).run { state to replacedBy })
        assertTrue(refresh().isEmpty)
    }

    @Test
    fun `a file that is only written again stays the same photo`() {
        gallery += file(1)
        refresh()
        val id = idAt(1)!!
        know(id, "content")
        contents["$MAIN/1"] = "content"
        gallery[0] = file(1, version = "1001-2")
        refresh().expect()
        assertEquals(id, idAt(1))
        // The same size, but another content.
        contents["$MAIN/1"] = "other"
        gallery[0] = file(1, version = "1001-3")
        refresh().expect(replaced = 1)
    }

    @Test
    fun `the old content comes back`() {
        gallery += file(1)
        refresh()
        val id = idAt(1)!!
        know(id, "content")
        gallery[0] = file(1, size = 5_000, version = "5000-2")
        refresh()
        val edited = idAt(1)!!
        gallery[0] = file(1, version = "1001-3", sha256 = "content")
        refresh().expect(replaced = 1)
        assertEquals(id, idAt(1))
        assertEquals(PhotoRow.HERE to null, photos.getValue(id).run { state to replacedBy })
        assertEquals(PhotoRow.OLD to id, photos.getValue(edited).run { state to replacedBy })
    }

    @Test
    fun `a photo with the ID of a deleted one is not its new content`() {
        gallery += file(1)
        refresh()
        val id = idAt(1)!!
        gallery[0] = file(1, name = "other.jpg", size = 9, version = "9-9", taken = 9)
        refresh().expect(added = 1, gone = 1)
        assertNull(photos.getValue(id).replacedBy)
    }

    @Test
    fun `copies are places of one photo`() {
        gallery += listOf(file(1, sha256 = "s"), file(2, sha256 = "s", folder = "Pictures"))
        refresh().expect(added = 1)
        val id = idAt(1)!!
        assertEquals(id, idAt(2))
        // One of them is changed. The other one still is the photo.
        gallery[1] = file(2, size = 4, version = "4-4", folder = "Pictures")
        refresh().expect(added = 1)
        assertEquals(PhotoRow.HERE, photos.getValue(id).state)
        gallery.removeAt(0)
        refresh().expect(gone = 1)
    }

    @Test
    fun `what the server said about a photo stays`() {
        gallery += file(1)
        refresh()
        val id = idAt(1)!!
        photos = photos + (id to photos.getValue(id).copy(state = PhotoRow.TRASHED))
        assertTrue(refresh().isEmpty)
        gallery.clear()
        refresh().expect()
        assertEquals(PhotoRow.TRASHED, photos.getValue(id).state)
    }

    @Test
    fun `a photo leaves its rule and stays`() {
        gallery += file(1)
        refresh()
        gallery[0] = file(1, rule = null)
        refresh().expect()
        assertNull(photos.getValue(idAt(1)!!).rule)
    }

    /** As on a new phone, where the rows come from a saved file. */
    @Test
    fun `rows without a place are found by their checksum`() {
        photos = mapOf("p" to PhotoRow("p", PhotoRow.HERE, "", "", 1_001, 0, 0, 0, 0, null, null, null, "content"))
        gallery += listOf(file(1), file(2))
        contents["$MAIN/1"] = "content"
        refresh().expect(added = 1)
        assertEquals("p", idAt(1))
        assertEquals("1.jpg", photos.getValue("p").name)
    }

    @Test
    fun `fast with 50,000 photos`() {
        gallery += (1L..50_000L).map { file(it, sha256 = "s$it") }
        refresh().expect(added = 50_000)
        val old = gallery.toList()
        gallery.clear()
        gallery += old.map { file(it.spot.mediaId + 100_000, it.name, it.size, it.version, it.taken) }
        val start = System.nanoTime()
        refresh().expect()
        val ms = (System.nanoTime() - start) / 1_000_000
        // A question per photo in lists would take minutes. The limit leaves room for a busy computer.
        assertTrue("$ms ms", ms < 10_000)
    }

    private companion object {
        const val MAIN = "external_primary"
        const val CARD = "1a2b-3c4d"
    }
}
