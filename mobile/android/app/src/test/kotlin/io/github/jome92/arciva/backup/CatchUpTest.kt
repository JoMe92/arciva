package io.github.jome92.arciva.backup

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

/** What a start of the app does about photos that nobody has sent. */
class CatchUpTest {
    private var enabled = true
    private var gallery: GalleryChange? = GalleryChange("a", 5)
    private var seen: GalleryChange? = GalleryChange("a", 5)
    private var waitsForUser = false
    private val done = mutableListOf<String>()
    private val catchUp =
        CatchUp({ enabled }, { done += "watch" }, { gallery }, { seen }, { waitsForUser }, { done += "run" })

    private fun start(): List<String> {
        done.clear()
        catchUp.afterStart()
        return done.toList()
    }

    @Test
    fun `a start without new photos plans no run`() = assertEquals(listOf("watch"), start())

    @Test
    fun `a new photo plans a run until one has seen it`() {
        gallery = GalleryChange("a", 6)
        assertEquals(listOf("watch", "run"), start())
        // The app ended before the run.
        assertEquals(listOf("watch", "run"), start())
        seen = gallery
        assertEquals(listOf("watch"), start())
    }

    @Test
    fun `a photo that comes before the next one is waited for counts`() {
        val catchUp = CatchUp({ true }, { gallery = GalleryChange("a", 6) }, { gallery }, { seen }, { false }, { done += "run" })
        catchUp.afterStart()
        assertEquals(listOf("run"), done)
    }

    /** A run without mobile data that went to its end, though files failed or were too large. */
    @Test
    fun `a file that cannot be sent plans no run at each start`() {
        gallery = GalleryChange("a", 6)
        CatchUp.afterRun(waitsForWifi = false, { done += "wifi" }) { seen = gallery }
        assertEquals(emptyList<String>(), done)
        repeat(3) { assertEquals(listOf("watch"), start()) }
        gallery = GalleryChange("a", 7)
        assertEquals(listOf("watch", "run"), start())
    }

    @Test
    fun `a photo that waits for Wi-Fi is planned once and not at each start`() {
        gallery = GalleryChange("a", 6)
        CatchUp.afterRun(waitsForWifi = true, { done += "wifi" }) {
            done += "note"
            seen = gallery
        }
        assertEquals(listOf("wifi", "note"), done)
        repeat(3) { assertEquals(listOf("watch"), start()) }
    }

    @Test
    fun `a photo is not noted if its run with Wi-Fi could not be planned`() {
        gallery = GalleryChange("a", 6)
        assertThrows(IllegalStateException::class.java) {
            CatchUp.afterRun(waitsForWifi = true, { throw IllegalStateException() }) { seen = gallery }
        }
        assertEquals(listOf("watch", "run"), start())
    }

    @Test
    fun `after the login has ended, a start waits for the user`() {
        gallery = GalleryChange("a", 6)
        waitsForUser = true
        repeat(3) { assertEquals(listOf("watch"), start()) }
        waitsForUser = false
        assertEquals(listOf("watch", "run"), start())
    }

    @Test
    fun `a deleted photo plans no run`() {
        gallery = GalleryChange("a", 4)
        assertEquals(listOf("watch"), start())
    }

    @Test
    fun `the first start after the update and a new gallery count as changes`() {
        seen = null
        assertEquals(listOf("watch", "run"), start())
        seen = GalleryChange("a", 5)
        gallery = GalleryChange("b", 1)
        assertEquals(listOf("watch", "run"), start())
    }

    @Test
    fun `nothing happens while the backup is off`() {
        enabled = false
        gallery = GalleryChange("a", 6)
        assertEquals(emptyList<String>(), start())
    }

    @Test
    fun `without the permission it only waits`() {
        gallery = null
        assertEquals(listOf("watch"), start())
    }

    @Test
    fun `the state survives being stored`() {
        val state = GalleryChange("1033:c2f8 e4", 12_345)
        assertEquals(state, GalleryChange.read(state.write()))
        for (broken in listOf(null, "", "5", "x a")) assertNull(GalleryChange.read(broken))
    }
}
