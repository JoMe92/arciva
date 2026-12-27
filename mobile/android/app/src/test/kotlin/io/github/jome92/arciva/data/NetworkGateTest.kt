package io.github.jome92.arciva.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NetworkGateTest {
    private var now = 0L
    private var why: String? = null
    private var asked = 0
    private val gate = NetworkGate({ asked += 1; why }, { now })

    @Test
    fun `shuts as soon as the network changes, and says why`() {
        assertFalse(gate.isShut())
        assertNull(gate.reason)
        why = "wifi"
        now = 999
        assertFalse(gate.isShut())
        assertEquals(1, asked)
        now = 1_000
        assertTrue(gate.isShut())
        assertEquals("wifi", gate.reason)
    }

    @Test
    fun `looks for some seconds after a connection broke off`() {
        assertFalse(gate.isShut())
        var seconds = 0
        // Between Wi-Fi and mobile data, there is no network for a moment.
        assertTrue(gate.isShutSoon { seconds += 1; if (seconds == 3) why = "wifi"; true })
        assertEquals("wifi", gate.reason)
        assertEquals(3, seconds)
    }

    @Test
    fun `does not look for ever, and not at all if the work has to end`() {
        var seconds = 0
        assertFalse(gate.isShutSoon { seconds += 1; true })
        assertEquals(15, seconds)
        assertFalse(gate.isShutSoon { seconds += 1; false })
        assertEquals(16, seconds)
        assertNull(gate.reason)
    }

    @Test
    fun `stays shut, and is shut from the start without a permission`() {
        why = "month"
        assertTrue(gate.isShut())
        why = null
        now = 60_000
        assertTrue(gate.isShut())
        assertEquals("month", gate.reason)
    }
}
