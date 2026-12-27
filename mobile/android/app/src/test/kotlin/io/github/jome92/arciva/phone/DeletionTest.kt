package io.github.jome92.arciva.phone

import org.junit.Assert.assertEquals
import org.junit.Test

class DeletionTest {
    private val gone = mutableListOf<String>()
    private val changed = mutableSetOf<String>()

    /** The names of last copies begin with "last", and those of files that Android does not know end with ".RAF". */
    private fun deletion(vararg photos: String, agreed: Int = 0): Deletion<String> {
        val last = photos.filterTo(mutableSetOf()) { it.startsWith("last") }
        val found = SpaceOnPhone.Found(photos.toList(), last, kept = 5, withChanges = 0, inTrash = 0, more = false)
        return Deletion(found, { !it.endsWith(".RAF") }, agreed, { it !in changed }) { gone.add(it) }
    }

    private fun Deletion.Ended.numbers() = listOf(deleted, kept, unasked)

    @Test
    fun `nothing goes before the answer, and nothing after a no`() {
        val deletion = deletion("a.jpg", "last.jpg", "b.RAF", "last.RAF", agreed = 1)
        assertEquals(listOf("a.jpg", "last.jpg"), deletion.asked)
        assertEquals(emptyList<String>(), gone)
        assertEquals(listOf(0, 5, 0), deletion.end(allowed = false).numbers())
        assertEquals(emptyList<String>(), gone)
    }

    @Test
    fun `after a yes, those that Android does not know go as well`() {
        assertEquals(listOf(4, 5, 1), deletion("a.jpg", "last.jpg", "b.RAF", "last.RAF", agreed = 1).end(allowed = true).numbers())
        assertEquals(listOf("b.RAF", "last.RAF"), gone)
    }

    @Test
    fun `no last copy goes without a question`() {
        // Also if the user has agreed to Android, which does not show it, or to fewer.
        assertEquals(listOf(2, 6, 0), deletion("a.jpg", "b.RAF", "last.RAF").end(allowed = true).numbers())
        assertEquals(listOf("b.RAF"), gone)
        gone.clear()
        val alone = deletion("last1.RAF", "last2.RAF", agreed = 1)
        assertEquals("nothing that Android would ask about", emptyList<String>(), alone.asked)
        assertEquals(listOf(0, 7, 0), alone.end(allowed = true).numbers())
        assertEquals(emptyList<String>(), gone)
        assertEquals(listOf(2, 5, 2), deletion("last1.RAF", "last2.RAF", agreed = 2).end(allowed = true).numbers())
    }

    @Test
    fun `what was changed while the question was open stays`() {
        val deletion = deletion("a.jpg", "b.RAF", "last.RAF", agreed = 1)
        changed += listOf("b.RAF", "last.RAF")
        assertEquals(listOf(1, 7, 0), deletion.end(allowed = true).numbers())
        assertEquals(emptyList<String>(), gone)
    }
}
