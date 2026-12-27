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
    fun `looks at once after a connection broke off`() {
        assertFalse(gate.isShut())
        why = "wifi"
        now = 10
        assertFalse(gate.isShut())
        assertTrue(gate.isShut(atOnce = true))
        assertEquals("wifi", gate.reason)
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
