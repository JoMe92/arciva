package io.github.jome92.arciva.share

import java.io.File
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private const val ME = "server me"
private const val OTHER = "server other"

class SharedFolderTest {
    @get:Rule
    val temporary = TemporaryFolder()

    private val root get() = temporary.root
    private val shared get() = SharedFolder(root)

    private fun key(number: Int) = "1766600000000-%04d.image.jpeg".format(number)

    private fun share(number: Int, known: String?, now: String? = known) {
        copy(number)
        shared.keep(key(number), known) { now }
    }

    private fun copy(number: Int) = shared.begin(key(number)).apply { mkdirs() }.resolve("$number.jpg").writeText("$number")

    private fun seenBy(owner: String?) = shared.of(owner).map { it.listFiles()!!.single().name }

    @Test
    fun `only the account that was known gets a photo`() {
        share(1, ME)
        assertEquals(listOf("1.jpg"), seenBy(ME))
        assertEquals("1", shared.file(ME, key(1))!!.readText())
        for (other in listOf(OTHER, null)) {
            assertTrue(seenBy(other).isEmpty())
            assertNull(shared.file(other, key(1)))
        }
        // Nor can somebody else delete it, or reach it with another name.
        shared.forget(OTHER, listOf(key(1)))
        shared.forgetAll(OTHER)
        assertNull(shared.file(OTHER, "../$ME/${key(1)}"))
        assertEquals(listOf("1.jpg"), seenBy(ME))
    }

    @Test
    fun `a switch to Phone while copying a share leaves it for the next login`() {
        share(1, known = null, now = SharedFolder.PHONE)
        share(2, SharedFolder.PHONE)
        assertEquals(listOf("2.jpg"), seenBy(SharedFolder.PHONE))
        shared.forgetAll(SharedFolder.PHONE)
        shared.adopt(ME)
        assertEquals(listOf("1.jpg"), seenBy(ME))
        assertTrue(seenBy(SharedFolder.PHONE).isEmpty())
    }

    @Test
    fun `what the phone got without a server goes to no login`() {
        share(1, SharedFolder.PHONE)
        share(2, null)
        // The start without a server, then a server, a login and its logout.
        shared.start(known = null, kept = setOf(SharedFolder.PHONE)).forEach { it.deleteRecursively() }
        assertEquals(listOf("1.jpg"), seenBy(SharedFolder.PHONE))
        shared.start(known = ME, kept = setOf(ME, SharedFolder.PHONE)).forEach { it.deleteRecursively() }
        shared.adopt(ME)
        // Only what came while nobody was known waits for the next login.
        assertEquals(listOf("2.jpg"), seenBy(ME))
        shared.forgetAll(ME)
        assertEquals(listOf("1.jpg"), seenBy(SharedFolder.PHONE))
    }

    @Test
    fun `after a login that has ended, another account sees nothing, and the same one everything`() {
        share(1, ME)
        shared.adopt(OTHER)
        shared.start(known = OTHER, kept = setOf(OTHER, ME))
        assertTrue(seenBy(OTHER).isEmpty())
        shared.adopt(ME)
        assertEquals(listOf("1.jpg"), seenBy(ME))
    }

    @Test
    fun `a photo that came without an account goes to the next login only`() {
        share(1, known = null)
        assertTrue(seenBy(null).isEmpty())
        // It also waits over a new start.
        assertTrue(shared.start(known = null, kept = emptySet()).isEmpty())
        shared.adopt(ME)
        shared.adopt(OTHER)
        assertEquals(listOf("1.jpg"), seenBy(ME))
        assertTrue(seenBy(OTHER).isEmpty())
        // The login came while it was copied.
        share(2, known = null, now = ME)
        assertEquals(listOf("1.jpg", "2.jpg"), seenBy(ME))
    }

    @Test
    fun `a copy that is ready after the logout belongs to nobody else`() {
        copy(1)
        shared.forgetAll(ME)
        shared.keep(key(1), ME) { OTHER }
        shared.adopt(OTHER)
        assertTrue(seenBy(OTHER).isEmpty())
        shared.start(known = OTHER, kept = setOf(OTHER)).forEach { it.deleteRecursively() }
        assertFalse(root.walk().any(File::isFile))
    }

    @Test
    fun `copies of an earlier version go to the known account`() {
        root.resolve(key(1)).apply { mkdirs() }.resolve("1.jpg").writeText("1")
        assertTrue(seenBy(ME).isEmpty())
        shared.start(known = ME, kept = setOf(ME))
        assertEquals(listOf("1.jpg"), seenBy(ME))
    }

    @Test
    fun `without a known account, copies of an earlier version are deleted`() {
        root.resolve(key(1)).apply { mkdirs() }.resolve("1.jpg").writeText("1")
        shared.start(known = null, kept = setOf(ME)).forEach { it.deleteRecursively() }
        shared.adopt(OTHER)
        assertTrue(seenBy(OTHER).isEmpty())
        assertFalse(root.walk().any(File::isFile))
    }

    @Test
    fun `without a server, nothing of its accounts stays`() {
        share(1, ME)
        share(2, known = null)
        shared.start(known = null, kept = emptySet()).forEach { it.deleteRecursively() }
        assertTrue(seenBy(ME).isEmpty())
        shared.adopt(OTHER)
        assertEquals(listOf("2.jpg"), seenBy(OTHER))
    }

    @Test
    fun `deletes chosen photos, and old ones that nobody wanted`() {
        share(1, ME)
        share(2, ME)
        share(3, ME)
        copy(4)
        shared.forget(ME, listOf(key(1)))
        assertEquals(listOf("2.jpg", "3.jpg"), seenBy(ME))
        for (old in listOf(shared.file(ME, key(2))!!.parentFile!!, shared.begin(key(4)))) old.setLastModified(1_000)
        shared.forgetOld(limit = 2_000)
        assertEquals(listOf("3.jpg"), seenBy(ME))
        assertFalse(shared.begin(key(4)).exists())
        assertNotNull(shared.file(ME, key(3)))
        assertThrows(IOException::class.java) { shared.keep(key(4), ME) { null } }
    }
}
