package io.github.jome92.arciva.backup

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RuleOwnersTest {
    private val party = Rule("a", setOf("1"), "7", "Party", mobileData = true, from = 5)
    private val camera = Rule("b", null, null, null, mobileData = false, from = null)
    private val mine = RuleOwners("s me", listOf(party, camera))

    @Test
    fun `another account sees the albums, but no project`() {
        assertEquals(listOf(party, camera), mine.shownTo("s me"))
        assertEquals(listOf(party.copy(project = null, title = null), camera), mine.shownTo("s you"))
        assertTrue(mine.of("s you").isEmpty())
        // The same account ID on another server is somebody else.
        assertTrue(mine.shownTo("t me").all { it.project == null && it.title == null })
    }

    @Test
    fun `each account keeps its rules while another one uses the backup`() {
        val alps = Rule("c", setOf("1"), "8", "Alps", mobileData = false, from = null)
        val yours = mine.with("s you", listOf(alps))
        assertEquals("s you", yours.owner)
        assertEquals(listOf(party, camera), yours.shownTo("s me"))
        val back = yours.with("s me", yours.shownTo("s me"))
        assertEquals(listOf(party, camera), back.rules)
        assertEquals(listOf(alps), back.shownTo("s you"))
        assertEquals(setOf("s you"), back.others.keys)
    }

    @Test
    fun `whoever has removed all rules is offered none of its own again`() {
        assertTrue(mine.with("s me", emptyList()).shownTo("s me").isEmpty())
    }

    @Test
    fun `rules without a known owner have no projects for anybody`() {
        val old = RuleOwners(null, listOf(party))
        assertEquals(null, old.shownTo("s me").single().project)
        assertTrue(old.with("s me", emptyList()).others.isEmpty())
    }

    @Test
    fun `all of it is kept as it is`() {
        val all = mine.with("s you", listOf(camera))
        assertEquals(all, RuleOwners.read(all.owner, BackupRules.write(all.rules), all.writeOthers()))
        assertEquals(RuleOwners(null, emptyList()), RuleOwners.read(null, null, null))
    }
}
