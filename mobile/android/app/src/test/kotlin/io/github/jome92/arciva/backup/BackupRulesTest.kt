package io.github.jome92.arciva.backup

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BackupRulesTest {
    private fun rule(id: String, albums: Set<String>?, project: String? = null, from: Long? = null) =
        Rule(id, albums, project, title = null, mobileData = false, from = from)

    @Test
    fun `the settings from before become the first rule`() {
        assertEquals(
            listOf(Rule("first", setOf("a", "b"), null, null, mobileData = true, from = null)),
            BackupRules.fromOldSettings("me", setOf("a", "b"), true),
        )
        // Nothing chosen still means the camera.
        assertNull(BackupRules.fromOldSettings("me", null, null).single().albums)
        // Who has turned the backup off finds the albums again.
        assertEquals(setOf("a"), BackupRules.fromOldSettings(null, setOf("a"), null).single().albums)
        assertTrue(BackupRules.fromOldSettings(null, null, null).isEmpty())
    }

    @Test
    fun `rules are kept as they are`() {
        val rules = listOf(
            Rule("a", null, null, null, mobileData = false, from = null),
            Rule("b", setOf("1", "2"), "7", "Müll & \"more\"", mobileData = true, from = 1_766_750_000_123),
            Rule("c", emptySet(), "8", null, mobileData = false, from = 5),
        )
        assertEquals(rules, BackupRules.read(BackupRules.write(rules)))
        assertTrue(BackupRules.read("[]").isEmpty())
    }

    @Test
    fun `an album belongs to one rule`() {
        val rules = listOf(rule("a", setOf("1", "2")), rule("b", setOf("3")))
        val saved = BackupRules.save(rules, rule("b", setOf("2", "3")), camera = setOf("1"))
        assertEquals(listOf(setOf("1"), setOf("2", "3")), saved.map(Rule::albums))
        assertEquals("b", BackupRules.of(saved, "2", isCamera = false)?.id)
        assertNull(BackupRules.of(saved, "4", isCamera = true))
    }

    @Test
    fun `the camera leaves the rule that has it without a choice`() {
        val rules = listOf(rule("a", null))
        val saved = BackupRules.save(rules, rule("b", setOf("cam")), camera = setOf("cam", "cam2"))
        assertEquals(listOf(setOf("cam2"), setOf("cam")), saved.map(Rule::albums))
        // Another album takes nothing from it.
        assertNull(BackupRules.save(rules, rule("b", setOf("x")), camera = setOf("cam")).first().albums)
        assertEquals(
            listOf(emptySet<String>(), null),
            BackupRules.save(rules, rule("b", null), camera = emptySet()).map(Rule::albums),
        )
    }

    @Test
    fun `the camera stays chosen if only the project changes`() {
        val rules = listOf(rule("a", null))
        // The interface names what it was shown, which is nothing while the camera has no photos.
        for (camera in listOf(setOf("cam"), emptySet())) {
            val saved = BackupRules.save(rules, rule("a", camera, project = "7"), camera).single()
            assertNull(saved.albums)
            assertEquals("7", saved.project)
        }
        assertEquals(setOf("x"), BackupRules.save(rules, rule("a", setOf("x")), setOf("cam")).single().albums)
    }

    @Test
    fun `the time counts at which a file came to the phone`() {
        val rule = rule("a", null, from = 10_900)
        assertTrue(rule.leavesOut(9_000))
        // Android knows only the second.
        assertFalse(rule.leavesOut(10_000))
        assertFalse(rule("a", null).leavesOut(0))
    }

    @Test
    fun `copies of a card belong to their import and not to a rule`() {
        val trip = ImportFolder("DCIM/Arciva/Trip", RuleOwners.PHONE, "7", "Trip")
        val rules = listOf(rule("a", null), rule("b", setOf("x")), BackupRules.ofCopies(trip))
        fun of(folder: String?) = BackupRules.of(rules, "x", isCamera = false, folder)
        assertEquals("7", of("DCIM/Arciva/Trip")?.project)
        assertEquals("7", of("DCIM/Arciva/Trip/100")?.project)
        assertEquals("b", of("DCIM/Arciva/Trip 2")?.id)
        assertEquals("b", of(null)?.id)
        assertEquals("a", BackupRules.of(rules, "cam", isCamera = true, "DCIM/Camera")?.id)
    }
}
