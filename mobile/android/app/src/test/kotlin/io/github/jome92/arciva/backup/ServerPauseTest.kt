package io.github.jome92.arciva.backup

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerPauseTest {
    /** Minutes until each try, as WorkManager counts them: 30 seconds, and twice as long after each one. */
    private fun day(): List<Double> {
        val at = mutableListOf(0.0)
        var tries = 0
        var paused = false
        while (at.last() < 24 * 60) {
            if (ServerPause.isTooLong(tries, paused)) {
                at += at.last() + ServerPause.LONGEST_MS / 60_000.0
                paused = true
                tries = 0
            } else {
                at += at.last() + 0.5 * (1 shl tries)
                tries++
            }
        }
        return at.dropLast(1)
    }

    @Test
    fun `waits longer after each try, but never more than half an hour`() {
        val at = day()
        assertEquals(listOf(0.0, 0.5, 1.5, 3.5, 7.5, 15.5, 31.5, 61.5, 91.5), at.take(9))
        assertTrue(at.zipWithNext { a, b -> b - a }.all { it <= 30 })
        assertEquals(53, at.size)
    }

    @Test
    fun `any number of tries is too many`() {
        assertEquals(listOf(false, true, true, true), listOf(5, 6, 40, 1_000).map { ServerPause.isTooLong(it, false) })
        assertTrue(ServerPause.isTooLong(0, true))
    }
}
