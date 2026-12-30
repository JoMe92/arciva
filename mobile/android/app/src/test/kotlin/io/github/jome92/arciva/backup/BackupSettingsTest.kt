package io.github.jome92.arciva.backup

import android.content.SharedPreferences
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Two accounts on one phone, and what an update from an older version makes of the settings. */
class BackupSettingsTest {
    private val stored = Preferences()
    private var server: String? = "https://arciva.example"
    private fun open() = BackupSettings(stored) { server }

    private val party = Rule("a", setOf("1"), "7", "Party", mobileData = true, from = null)
    private val camera = Rule("b", setOf("2"), null, null, mobileData = false, from = 5)
    private val offered = listOf(party.copy(project = null, title = null), camera)
    private val alps = Rule("c", setOf("1"), "8", "Alps", mobileData = false, from = null)

    /** The first account backs up this phone. */
    private val settings = open().apply {
        connect("me", listOf(party, camera))
        problem = "The film of the first account is broken."
        completedAt = 9
    }

    private fun assertFirstGoesOn() {
        val now = open()
        assertTrue(now.enabled)
        assertEquals("me", now.account)
        assertEquals(listOf(party, camera), now.rules)
        assertEquals(listOf(party, camera), now.seenBy("me").rules)
        assertTrue(now.seenBy("me").enabled)
        assertEquals("The film of the first account is broken.", now.problem)
        assertEquals(9, now.completedAt)
        assertTrue(now.seenBy("you").othersBackup)
    }

    @Test
    fun `the second account hears nothing of the first one but its albums`() {
        assertEquals(
            Seen(offered, enabled = false, othersBackup = true, isOffer = true, problem = null, completedAt = 0),
            settings.seenBy("you"),
        )
        assertEquals(emptyList<Rule>(), settings.seenBy(null).rules)
        assertFirstGoesOn()
    }

    @Test
    fun `copies without a server stay when a server is left, and no account sends them`() {
        settings.addImport(RuleOwners.PHONE, "DCIM/Arciva/Trip", "7", "Trip", isCard = true)
        settings.addImport("me", "DCIM/Arciva/Party", "8", "Party", isCard = true)
        settings.forgetImports()
        assertEquals(listOf("DCIM/Arciva/Trip"), open().imports.map(ImportFolder::path))
        assertEquals(listOf("7"), open().copiesOfPhone.map(ImportFolder::project))

        settings.takePhoneRules("me", mapOf("7" to "9"), null)
        assertEquals(emptyList<ImportFolder>(), open().copiesOfPhone)
        assertEquals(emptyList<ImportFolder>(), open().imports.filter { it.account == "me" })
        // Otherwise the next import could take the same folder, and send what is in it.
        settings.forgetImports()
        assertEquals(listOf("DCIM/Arciva/Trip"), open().imports.map(ImportFolder::path))
        assertNull(open().imports.single().project)
    }

    @Test
    fun `parking a server shows the whole camera and preserves each account's rules`() {
        settings.save("you", listOf(alps))
        val address = server
        server = null
        assertNull(open().account)
        assertFalse(open().enabled)
        assertEquals(
            Seen(listOf(BackupRules.CAMERA), enabled = false, othersBackup = false, isOffer = false, problem = null, completedAt = 0),
            open().seenBy(RuleOwners.PHONE),
        )
        val local = camera.copy(id = "here", albums = setOf("3"), from = null)
        open().save(RuleOwners.PHONE, listOf(local))
        server = address
        assertFirstGoesOn()
        assertEquals(listOf(alps), open().seenBy("you").rules)
        server = null
        assertEquals(listOf(local), open().seenBy(RuleOwners.PHONE).rules)
    }

    @Test
    fun `a phone alone begins with the camera, and an account does not`() {
        val new = BackupSettings(Preferences()) { null }
        assertEquals(listOf(BackupRules.CAMERA), new.rulesFor(RuleOwners.PHONE))
        assertEquals(listOf(BackupRules.CAMERA), new.seenBy(RuleOwners.PHONE).rules)
        assertFalse(new.seenBy(RuleOwners.PHONE).enabled)
        assertEquals(emptyList<Rule>(), new.rulesFor("me"))
        // Another album does not take the place of the camera.
        new.save(RuleOwners.PHONE, BackupRules.save(new.rulesFor(RuleOwners.PHONE), alps, emptySet()))
        assertEquals(listOf(BackupRules.CAMERA, alps), new.rulesFor(RuleOwners.PHONE))
    }

    @Test
    fun `turning the backup on takes no project over, and the first one waits with its rules`() {
        settings.connect("you")
        assertEquals("you", open().account)
        assertEquals(offered, open().rules)
        assertNull(open().problem)
        assertEquals(0, open().completedAt)
        val first = open().seenBy("me")
        assertEquals(listOf(party, camera), first.rules)
        assertTrue(first.othersBackup)
        assertFalse(first.enabled)

        settings.save("you", listOf(alps))
        settings.connect("me")
        assertEquals(listOf(party, camera), open().rules)
        assertEquals(listOf(alps), open().seenBy("you").rules)
        assertFalse(open().seenBy("you").enabled)
    }

    /** Were they two, the app could be killed while the first backup is off and the second has no rule. */
    @Test
    fun `the first rule and the backup are stored in one step`() {
        val before = stored.writes
        settings.connect("you", listOf(alps))
        assertEquals(before + 1, stored.writes)
        assertEquals("you" to listOf(alps), open().account to open().rules)
        assertTrue(open().enabled)
        assertEquals(listOf(party, camera), open().seenBy("me").rules)
    }

    @Test
    fun `changing an offered rule only stores it for the second account`() {
        val changed = listOf(offered[0].copy(project = "8", title = "Alps"), camera)
        settings.save("you", changed)
        assertFirstGoesOn()
        assertEquals(changed, open().seenBy("you").rules)
        assertFalse(open().isOffer("you"))

        settings.connect("you")
        assertEquals(changed, open().rules)
        assertEquals(listOf(party, camera), open().seenBy("me").rules)
    }

    @Test
    fun `mobile data of an offered rule does not touch the first account`() {
        settings.save("you", offered.map { it.copy(mobileData = !it.mobileData) })
        assertFirstGoesOn()
        assertTrue(open().importsMobile("me"))
        assertFalse(open().importsMobile("you"))
    }

    @Test
    fun `an import is only of a card if every import into its folder was`() {
        fun add(folder: String, isCard: Boolean) = settings.addImport("me", folder, null, null, isCard)
        fun isCard(folder: String) = open().imports.single { it.path == folder }.isCard
        add("DCIM/Arciva/Card", true)
        add("DCIM/Arciva/Phone", false)
        assertTrue(isCard("DCIM/Arciva/Card"))
        assertFalse(isCard("DCIM/Arciva/Phone"))
        // What was copied before can still wait there.
        add("DCIM/Arciva/Phone", true)
        assertFalse(isCard("DCIM/Arciva/Phone"))
        add("DCIM/Arciva/Card", false)
        assertFalse(isCard("DCIM/Arciva/Card"))
        assertEquals(2, open().imports.size)
    }

    @Test
    fun `an import of an earlier version could be of the phone`() {
        stored.edit().putString("imports", """[{"path":"DCIM/Arciva/Old","account":"me"}]""").commit()
        assertFalse(open().imports.single().isCard)
    }

    @Test
    fun `removing an offered rule does not touch the first account`() {
        settings.remove("you", "a")
        assertFirstGoesOn()
        assertEquals(listOf(camera), open().seenBy("you").rules)
    }

    @Test
    fun `removed rules are not offered again, and the first account goes on`() {
        settings.remove("you", "a")
        settings.remove("you", "b")
        assertFirstGoesOn()
        assertEquals(emptyList<Rule>(), open().seenBy("you").rules)
        assertFalse(open().isOffer("you"))
        // Somebody else who never had rules still gets the offer.
        assertEquals(offered, open().seenBy("third").rules)
    }

    @Test
    fun `only its own account turns the backup off`() {
        settings.disconnect("you")
        assertFirstGoesOn()
        settings.disconnect("me")
        assertFalse(open().enabled)
        assertEquals(listOf(party, camera), open().seenBy("me").rules)
    }

    @Test
    fun `without its last rule the own backup is off`() {
        settings.remove("me", "a")
        assertTrue(open().enabled)
        settings.remove("me", "b")
        assertNull(open().account)
    }

    @Test
    fun `the same account on another server is somebody else`() {
        settings.disconnect()
        server = "https://other.example"
        assertEquals(offered, open().seenBy("me").rules)
        assertFalse(open().enabled)
        server = "https://arciva.example"
        assertEquals(listOf(party, camera), open().seenBy("me").rules)
    }

    @Test
    fun `an update from a release leaves the backup on, with the same account and albums`() {
        stored.clear()
        stored.edit().putString("account", "me").putBoolean("mobile-data", true).putStringSet("albums", setOf("1", "2"))
            .putLong("completed-at", 5).commit()
        val rule = Rule(BackupRules.FIRST, setOf("1", "2"), null, null, mobileData = true, from = null)
        repeat(2) {
            assertTrue(open().enabled)
            assertEquals("me", open().account)
            assertEquals(listOf(rule), open().rules)
            assertEquals(Seen(listOf(rule), enabled = true, othersBackup = false, isOffer = false, null, 5), open().seenBy("me"))
            assertTrue(open().doubted.isEmpty())
        }
        assertTrue(open().seenBy("you").othersBackup)
    }

    @Test
    fun `an update from a release with the backup off keeps the albums`() {
        stored.clear()
        stored.edit().putStringSet("albums", setOf("1", "2")).commit()
        val rule = Rule(BackupRules.FIRST, setOf("1", "2"), null, null, mobileData = false, from = null)
        repeat(2) {
            assertFalse(open().enabled)
            assertNull(open().account)
            assertEquals(listOf(rule), open().seenBy("me").rules)
            assertFalse(open().seenBy("me").othersBackup)
        }
        open().connect("me")
        assertEquals(listOf(rule), open().rules)
    }

    @Test
    fun `rules from the time without a server are offered to the first account`() {
        stored.clear()
        server = null
        open().save(RuleOwners.PHONE, listOf(party, camera))
        assertEquals(listOf(party, camera), open().seenBy(RuleOwners.PHONE).rules)
        assertFalse(open().enabled)
        server = "https://arciva.example"
        assertEquals(offered, open().seenBy("me").rules)
        assertTrue(open().isOffer("me"))
        open().connect("me")
        assertEquals(offered, open().rules)
        // Without the server again, the phone still has its own.
        open().disconnect()
        server = null
        assertEquals(listOf(party, camera), open().seenBy(RuleOwners.PHONE).rules)
    }

    /** Only between two releases. Their rules may have come from somebody else. */
    @Test
    fun `projects of rules without a noted owner are in doubt until a run has asked`() {
        stored.clear()
        stored.edit().putString("rules", BackupRules.write(listOf(party, camera))).putString("account", "me")
            .putString("server", server).commit()
        assertEquals(listOf(party, camera), open().rules)
        assertEquals(setOf("7"), open().doubted)
        // Also if the user changes something before the run.
        open().save("me", listOf(party, camera, alps))
        assertEquals(setOf("7"), open().doubted)
        open().trust()
        assertTrue(open().doubted.isEmpty())
        assertEquals(listOf(party, camera, alps), open().rules)
    }

    @Test
    fun `rules without a noted owner are never lost`() {
        stored.clear()
        stored.edit().putString("rules", BackupRules.write(listOf(party, camera))).commit()
        assertEquals(offered, open().seenBy("you").rules)
        open().connect("you", listOf(alps))
        assertEquals(listOf(alps), open().rules)
        assertTrue(stored.getString("rules-others", "")!!.contains("Party"))
    }
}

/** Like those of Android, only in memory. */
class Preferences : SharedPreferences {
    private val values = mutableMapOf<String, Any?>()

    /** How often something was written. The app can be killed after each of them. */
    var writes = 0
        private set

    fun clear() = values.clear()

    override fun getAll(): Map<String, *> = values
    override fun getString(key: String, usual: String?) = values[key] as String? ?: usual

    @Suppress("UNCHECKED_CAST")
    override fun getStringSet(key: String, usual: Set<String>?) = values[key] as Set<String>? ?: usual
    override fun getInt(key: String, usual: Int) = values[key] as Int? ?: usual
    override fun getLong(key: String, usual: Long) = values[key] as Long? ?: usual
    override fun getFloat(key: String, usual: Float) = values[key] as Float? ?: usual
    override fun getBoolean(key: String, usual: Boolean) = values[key] as Boolean? ?: usual
    override fun contains(key: String) = key in values
    override fun registerOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit
    override fun unregisterOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit

    override fun edit() = object : SharedPreferences.Editor {
        private val changes = mutableListOf<() -> Unit>()

        private fun later(action: () -> Unit) = apply { changes += action }
        private fun put(key: String, value: Any?) =
            later { if (value == null) values.remove(key) else values[key] = value }

        override fun putString(key: String, value: String?) = put(key, value)
        override fun putStringSet(key: String, value: Set<String>?) = put(key, value)
        override fun putInt(key: String, value: Int) = put(key, value)
        override fun putLong(key: String, value: Long) = put(key, value)
        override fun putFloat(key: String, value: Float) = put(key, value)
        override fun putBoolean(key: String, value: Boolean) = put(key, value)
        override fun remove(key: String) = put(key, null)
        override fun clear() = later(values::clear)
        override fun apply() {
            changes.forEach { it() }
            writes++
        }
        override fun commit() = true.also { apply() }
    }
}
