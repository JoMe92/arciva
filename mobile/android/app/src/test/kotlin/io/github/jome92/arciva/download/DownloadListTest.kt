package io.github.jome92.arciva.download

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DownloadListTest {
    private var kept: String? = null
    private fun list() = DownloadList({ kept }) { kept = it }

    private fun download(id: String) = Download(id, 0, "http://a.example", "/v1/a?b=1", "a.zip", null, "me", false, 5)

    @Test
    fun outlivesTheApp() {
        assertTrue(list().add(download("a")))
        list().change("a") { it.copy(place = "content://1", version = "\"v\"", total = 7, restarts = 2, isComplete = true) }
        assertEquals(
            download("a").copy(number = 100, place = "content://1", version = "\"v\"", total = 7, restarts = 2, isComplete = true),
            list().find("a"),
        )
        // Forgets it again.
        list().change("a") { it.copy(version = null, total = null) }
        assertEquals(null to null, list().find("a")!!.run { version to total })
    }

    /** An older download of the system is taken over only once, also if the app ends in between. */
    @Test
    fun hasEachOnlyOnce() {
        assertTrue(list().add(download("system-1")))
        assertFalse(list().add(download("system-1").copy(name = "other")))
        assertEquals("a.zip", list().all().single().name)
    }

    @Test
    fun givesEachANumberOfItsOwn() {
        for (id in listOf("a", "b", "c")) list().add(download(id))
        assertNotNull(list().remove("b"))
        list().add(download("d"))
        assertEquals(mapOf("a" to 100, "c" to 102, "d" to 101), list().all().associate { it.id to it.number })
    }

    @Test
    fun whatIsOverStaysOver() {
        list().add(download("a"))
        list().remove("a")
        assertNull(list().change("a") { it.copy(total = 1) })
        assertNull(list().remove("a"))
        assertTrue(list().all().isEmpty())
    }
}
