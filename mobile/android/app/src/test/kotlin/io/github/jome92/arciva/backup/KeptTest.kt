package io.github.jome92.arciva.backup

import kotlin.concurrent.thread
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The job that keeps Android from freezing the app while it works. */
class KeptTest {
    private val ended = mutableListOf<String>()
    private val kept = Kept<String> { ended += it }

    @Test
    fun `the job ends with the work`() {
        assertTrue(kept.started("a"))
        assertTrue(kept.awaitStart(0))
        assertFalse(kept.isLost)
        assertEquals(emptyList<String>(), ended)
        kept.finish()
        kept.finish()
        assertEquals(listOf("a"), ended)
    }

    @Test
    fun `the work waits for the job`() {
        val job = thread {
            Thread.sleep(100)
            kept.started("a")
        }
        assertTrue(kept.awaitStart(10_000))
        job.join()
    }

    @Test
    fun `nothing works without a job`() {
        assertFalse(kept.awaitStart(20))
        kept.finish()
        // It comes after all, and ends at once.
        assertFalse(kept.started("late"))
        assertEquals(emptyList<String>(), ended)
    }

    @Test
    fun `the work stops if Android takes the job away`() {
        kept.started("a")
        kept.lost()
        assertTrue(kept.isLost)
        kept.finish()
        // Android has ended it already.
        assertEquals(emptyList<String>(), ended)
        assertFalse(kept.started("b"))
    }

    @Test
    fun `a job that is lost before the work begins starts nothing`() {
        thread {
            Thread.sleep(50)
            kept.lost()
        }
        assertFalse(kept.awaitStart(10_000))
    }
}
