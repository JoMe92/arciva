package io.github.jome92.arciva.backup

import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TurnTest {
    private val turn = Turn()

    @Test
    fun `only one run sends at a time`() {
        assertTrue(turn.take("backup", 0) { false })
        assertFalse(turn.take("mobile", 20) { false })
        assertEquals("the other one has to be started again", setOf("mobile"), turn.leave())
        assertTrue(turn.take("mobile", 0) { false })
        assertTrue(turn.leave().isEmpty())
        assertFalse(turn.isTaken)
    }

    @Test
    fun `what the user has started goes first`() {
        assertTrue(turn.take("backup", 0) { false })
        val first = CompletableFuture.supplyAsync { turn.takeFirst { false } }
        while (!turn.isWanted) Thread.sleep(5)
        turn.leave()
        assertTrue(first.get(10, TimeUnit.SECONDS))
        assertFalse(turn.isWanted)
        assertFalse(turn.take("backup", 0) { false })
    }

    @Test
    fun `a run that was stopped does not wait`() {
        assertTrue(turn.take("backup", 0) { false })
        assertFalse(turn.takeFirst { true })
        assertFalse(turn.isWanted)
    }
}
