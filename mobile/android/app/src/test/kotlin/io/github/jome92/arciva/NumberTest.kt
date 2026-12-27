package io.github.jome92.arciva

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NumberTest {
    /** The amount of a month is mostly below 2 GB, and a film can be above it. */
    @Test
    fun readsSmallAndLargeNumbers() {
        val call = JSONObject("""{"small": 524288000, "large": 5368709120, "text": "7", "empty": null}""")
        assertEquals(524_288_000L, call.number("small"))
        assertEquals(5_368_709_120L, call.number("large"))
        assertNull(call.number("text"))
        assertNull(call.number("empty"))
        assertNull(call.number("missing"))
    }
}
