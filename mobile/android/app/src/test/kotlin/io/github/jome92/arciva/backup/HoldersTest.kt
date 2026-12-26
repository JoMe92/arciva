package io.github.jome92.arciva.backup

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The job that keeps Android from freezing the app while it works. */
class HoldersTest {
    private val done = mutableListOf<String>()
    private val holders = Holders<String>({ done += "plan" }, { done += "cancel" }) { done += "end $it" }

    @Test
    fun `the job runs as long as the work`() {
        holders.hold()
        assertTrue(holders.started("a"))
        assertEquals(listOf("plan"), done)
        holders.release()
        assertEquals(listOf("plan", "end a", "cancel"), done)
    }

    @Test
    fun `two pieces of work share it until the last one ends`() {
        holders.hold()
        holders.started("a")
        holders.hold()
        holders.release()
        assertEquals(listOf("plan"), done)
        holders.release()
        assertEquals(listOf("plan", "end a", "cancel"), done)
    }

    @Test
    fun `it ends at once if the work was quicker or the app has ended`() {
        holders.hold()
        holders.release()
        assertFalse(holders.started("late"))
        assertEquals(listOf("plan", "cancel"), done)
    }

    @Test
    fun `it comes again if Android stops it during the work`() {
        holders.hold()
        holders.started("a")
        assertTrue(holders.stopped())
        assertTrue(holders.started("b"))
        holders.release()
        assertFalse(holders.stopped())
        assertEquals(listOf("plan", "end b", "cancel"), done)
    }

    @Test
    fun `the next work plans a new one`() {
        repeat(2) {
            holders.hold()
            holders.release()
        }
        assertEquals(listOf("plan", "cancel", "plan", "cancel"), done)
    }
}
