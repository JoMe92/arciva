package io.github.jome92.arciva.backup

import org.junit.Assert.assertEquals
import org.junit.Test

class RememberedTest {
    private val photos = Remembered<List<String>>()
    private var reads = 0

    private fun get(state: Any?, answer: List<String>? = listOf("photo")) = photos.get(state) {
        reads++
        answer
    }

    @Test
    fun readsAgainOnlyAfterAChange() {
        repeat(3) { assertEquals(listOf("photo"), get(1)) }
        assertEquals(1, reads)
        assertEquals(emptyList<String>(), get(2, emptyList()))
        assertEquals(2, reads)
        // Also back to an earlier state.
        get(1)
        assertEquals(3, reads)
    }

    @Test
    fun keepsNothingWithoutAState() {
        repeat(2) { get(null) }
        assertEquals(2, reads)
        get(1)
        assertEquals(3, reads)
    }

    @Test
    fun asksAgainAfterNoAnswer() {
        assertEquals(null, get(1, null))
        assertEquals(listOf("photo"), get(1))
        assertEquals(2, reads)
    }

    @Test
    fun forgetsWhatTheStateDoesNotShow() {
        get(1)
        photos.forget()
        assertEquals(emptyList<String>(), get(1, emptyList()))
        assertEquals(2, reads)
    }
}
