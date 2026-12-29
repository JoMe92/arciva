package io.github.jome92.arciva.library

import java.io.File
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class RemovedFilesTest {
    @get:Rule
    val folder = TemporaryFolder()
    private val file by lazy { File(folder.root, "library.db.removed") }
    private val one = RemovedFile(Spot("external_primary", 1), "a \"b\".jpg", "10-1")
    private val two = RemovedFile(Spot("card", 2), null, null)

    /** As after a new start of the app. */
    private fun list() = RemovedFiles(file)

    @Test
    fun `it counts only after the database is lost, and then until the photos are found`() {
        list().keep(mapOf("" to setOf(one), "server me" to setOf(one, two)))
        assertEquals(emptySet<RemovedFile>(), list().lost(""))
        list().databaseIsLost()
        assertEquals(setOf(one), list().lost(""))
        assertEquals(setOf(one, two), list().lost("server me"))
        assertEquals(emptySet<RemovedFile>(), list().lost("server other"))
        // The new database knows nothing yet, and says so.
        list().keep(emptyMap())
        list().found("server me", setOf(one))
        assertEquals(setOf(two), list().lost("server me"))
        assertEquals(setOf(one), list().lost(""))
    }

    @Test
    fun `a second break forgets nothing`() {
        list().keep(mapOf("" to setOf(one)))
        list().databaseIsLost()
        list().keep(mapOf("" to setOf(two)))
        list().databaseIsLost()
        list().databaseIsLost()
        assertEquals(setOf(one, two), list().lost(""))
    }

    @Test
    fun `it moves with the scopes of a server`() {
        list().keep(mapOf("http://a me" to setOf(one), "http://ab me" to setOf(two)))
        list().databaseIsLost()
        list().moveScopes("http://a ", "key ")
        assertEquals(listOf(setOf(one), emptySet(), setOf(two)), listOf("key me", "http://a me", "http://ab me").map(list()::lost))
    }

    @Test
    fun `without anything removed, there is no file`() {
        list().keep(emptyMap())
        assertFalse(file.exists())
        list().keep(mapOf("" to setOf(one)))
        list().keep(emptyMap())
        assertFalse(file.exists())
    }

    @Test
    fun `what cannot be written down is an error`() {
        File("${file.path}.new").mkdirs()
        val list = list()
        assertThrows(IOException::class.java) { list.keep(mapOf("" to setOf(one))) }
    }

    @Test
    fun `a list that cannot be read is empty, and is written again`() {
        for (broken in listOf("", "{", "[]", """{"now":{"":[[1]]},"lost":{}}""")) {
            file.writeText(broken)
            assertEquals(emptySet<RemovedFile>(), list().lost(""))
            list().keep(mapOf("" to setOf(one)))
            list().databaseIsLost()
            assertEquals(setOf(one), list().lost(""))
        }
    }

    @Test
    fun `if the app ends before the library says so, the next change corrects the list`() {
        list().keep(mapOf("" to setOf(one, two)))
        list().keep(mapOf("" to setOf(one)))
        list().databaseIsLost()
        assertEquals(setOf(one), list().lost(""))
    }
}
