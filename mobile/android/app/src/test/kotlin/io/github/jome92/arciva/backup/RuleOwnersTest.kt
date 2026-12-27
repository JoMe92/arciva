package io.github.jome92.arciva.backup

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RuleOwnersTest {
    private val party = Rule("a", setOf("1"), "7", "Party", mobileData = true, from = 5)
    private val camera = Rule("b", null, null, null, mobileData = false, from = null)
    private val alps = Rule("c", setOf("1"), "8", "Alps", mobileData = false, from = null)
    private val mine = RuleOwners("s me", listOf(party, camera), active = true)

    @Test
    fun `another account sees the albums, but no project`() {
        assertEquals(listOf(party, camera), mine.shownTo("s me"))
        assertEquals(listOf(party.copy(project = null, title = null), camera), mine.shownTo("s you"))
        assertNull(mine.of("s you"))
        // The same account ID on another server is somebody else.
        assertTrue(mine.shownTo("t me").all { it.project == null && it.title == null })
    }

    @Test
    fun `no change of another account touches whose backup is on`() {
        val changes = listOf(
            mine.with("s you", listOf(alps)),
            mine.with("s you", emptyList()),
            mine.without("s you", "a"),
            mine.without("s you", "a").without("s you", "b"),
            mine.disconnect("s you"),
        )
        for (now in changes) {
            assertEquals(Triple("s me", listOf(party, camera), true), Triple(now.owner, now.rules, now.active))
        }
    }

    @Test
    fun `each account keeps its rules while another one uses the backup`() {
        val yours = mine.connect("s you", listOf(alps))
        assertEquals("s you" to true, yours.owner to yours.active)
        assertEquals(listOf(party, camera), yours.shownTo("s me"))
        val back = yours.connect("s me", yours.shownTo("s me"))
        assertEquals(listOf(party, camera), back.rules)
        assertEquals(listOf(alps), back.shownTo("s you"))
        assertEquals(setOf("s you"), back.others.keys)
    }

    @Test
    fun `whoever has removed all rules is offered none again`() {
        assertTrue(mine.with("s me", emptyList()).shownTo("s me").isEmpty())
        val removed = mine.without("s you", "a").without("s you", "b")
        assertTrue(removed.shownTo("s you").isEmpty())
        val again = RuleOwners.read(removed.owner, BackupRules.write(removed.rules), removed.writeOthers(), active = true)
        assertEquals(removed, again)
        assertTrue(again.shownTo("s you").isEmpty())
    }

    @Test
    fun `rules without a known owner have no projects for anybody, and are kept`() {
        val old = RuleOwners(null, listOf(party))
        assertNull(old.shownTo("s me").single().project)
        assertTrue(old.isOffer("s me"))
        assertEquals(listOf(listOf(party)), old.connect("s me", emptyList()).others.values.toList())
        assertTrue(RuleOwners(null, emptyList()).connect("s me", listOf(alps)).others.isEmpty())
    }
}
