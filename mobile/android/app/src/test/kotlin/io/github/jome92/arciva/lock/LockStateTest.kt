package io.github.jome92.arciva.lock

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LockStateTest {
    private var time = 1_000L
    private val state = LockState { time }

    @Test
    fun asksAtTheStart() {
        assertTrue(state.isLocked())
        state.unlock()
        assertFalse(state.isLocked())
    }

    @Test
    fun aShortWayToAnotherAppIsNoReasonToAsk() {
        state.unlock()
        state.leave()
        time += LockState.AWAY_MS - 1
        assertFalse(state.isLocked())
        state.comeBack()
        // What counts is the time away, not how long the app is in use.
        time += 10 * LockState.AWAY_MS
        assertFalse(state.isLocked())
    }

    @Test
    fun asksAfterALongerTime() {
        state.unlock()
        state.leave()
        time += LockState.AWAY_MS
        assertTrue(state.isLocked())
        state.comeBack()
        assertTrue("coming back alone opened it", state.isLocked())
    }

    @Test
    fun leavingALockedAppDoesNotOpenIt() {
        state.leave()
        time += 1
        assertTrue(state.isLocked())
        state.comeBack()
        assertTrue(state.isLocked())
    }
}
