package io.github.jome92.arciva

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.provider.DocumentsContract
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.jome92.arciva.OpenUpload
import io.github.jome92.arciva.backup.BackupDatabase
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.Checksum
import io.github.jome92.arciva.backup.Entry
import io.github.jome92.arciva.backup.FileOrigin
import io.github.jome92.arciva.backup.PickedFile
import io.github.jome92.arciva.backup.PickedFiles
import io.github.jome92.arciva.backup.Rule
import io.github.jome92.arciva.backup.SourceFile
import java.io.File
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** What the phone knows stays after an update of the app. */
@RunWith(AndroidJUnit4::class)
class BackupUpgradeTest {
    private val context: Context = InstrumentationRegistry.getInstrumentation().targetContext
    private val account = "https://arciva.example me"

    private class Known(override val key: String, override val project: String? = null) : SourceFile {
        override val version = "10-1"
        override val name = key
        override val type = "image/jpeg"
        override val folder: String? = null
        override val origin = FileOrigin.GALLERY
        override val rule = "r"
        override val size = 10L
        override fun open() = ByteArray(10).inputStream()
    }

    @After
    fun tidy() {
        context.deleteDatabase(NAME)
        context.getSharedPreferences("backup", Context.MODE_PRIVATE).edit().clear().commit()
        Server.save(context, null)
    }

    @Test
    fun theLogKeepsAllRows() {
        context.deleteDatabase(NAME)
        // As version 1 has made it.
        SQLiteDatabase.openOrCreateDatabase(context.getDatabasePath(NAME).apply { parentFile!!.mkdirs() }, null).use { old ->
            old.execSQL(
                """CREATE TABLE files (
                    account TEXT NOT NULL, file TEXT NOT NULL, version TEXT NOT NULL, sha256 TEXT, size INTEGER,
                    asset_id TEXT, token TEXT, state TEXT NOT NULL, reason TEXT, PRIMARY KEY (account, file)
                ) WITHOUT ROWID""",
            )
            old.execSQL("INSERT INTO files VALUES ('$account', 'sent', '10-1', 'aa', 10, 'photo-1', NULL, 'done', NULL)")
            old.execSQL("INSERT INTO files VALUES ('$account', 'known', '10-1', 'bb', 10, NULL, NULL, 'done', NULL)")
            old.execSQL("INSERT INTO files VALUES ('$account', 'half', '10-1', 'cc', 10, 'photo-3', 't', 'open', NULL)")
            old.execSQL("INSERT INTO files VALUES ('$account', 'bad', '10-1', NULL, NULL, NULL, NULL, 'failed', 'Broken')")
            old.execSQL("INSERT INTO files VALUES ('other', 'sent', '10-1', 'aa', 10, 'photo-9', NULL, 'done', NULL)")
            old.version = 1
        }
        BackupDatabase(context, NAME).use { database ->
            val log = BackupLog(database, account)
            val entries = log.entries()
            assertEquals(mapOf("sent" to "done", "known" to "done", "half" to "open", "bad" to "failed"), entries.mapValues { it.value.state })
            assertEquals("Broken", entries["bad"]?.reason)
            assertNull(entries["sent"]?.project)
            assertEquals(0L, entries["sent"]?.doneAt)
            // An upload goes on after the update.
            assertEquals(OpenUpload("photo-3", "t"), log.upload(Known("half")))
            // Only what this phone has sent itself.
            assertEquals(listOf("photo-1"), log.sentByPhone().map { it.photo.assetId })
            assertFalse(log.marked)
            log.marked = true
            assertTrue(BackupLog(database, account).marked)
            assertFalse(BackupLog(database, "other").marked)

            log.finish(Known("sent"), "7")
            assertEquals("7", log.entries()["sent"]?.project)
            assertTrue(log.entries()["sent"]!!.doneAt > 0)
            assertEquals(Checksum("aa", 10), log.checksum(Known("sent")))
            assertEquals(listOf("sent" to "10-1"), log.filesOf("photo-1"))
            log.keepChecksum(Known("copy"), Checksum("aa", 10))
            log.keepUpload(Known("copy"), OpenUpload("photo-1", "t", known = true, project = null))
            log.finish(Known("copy"), null)
            assertEquals(setOf("sent", "copy"), log.filesOf("photo-1").map { it.first }.toSet())
            log.fail(Known("large"), "The file is larger than 1 MB.", tooLarge = true)
            assertTrue(log.entries()["large"]!!.tooLarge)

            log.keepMade("7")
            log.keepGone("7")
            assertTrue(BackupLog(database, account).run { isMade("7") && isGone("7") })
            assertFalse(BackupLog(database, "other").isGone("7"))
            log.forgetGone("7")
            assertFalse(BackupLog(database, account).run { isMade("7") || isGone("7") })
        }
        // A new phone gets the same table.
        context.deleteDatabase(NAME)
        BackupDatabase(context, NAME).use { assertEquals(emptyMap<String, Entry>(), BackupLog(it, account).entries()) }
    }

    @Test
    fun theSettingsBecomeTheFirstRule() {
        val old = context.getSharedPreferences("backup", Context.MODE_PRIVATE)
        Server.save(context, "https://arciva.example")
        old.edit().clear().putString("account", "me").putBoolean("mobile-data", true).putStringSet("albums", setOf("1", "2")).commit()
        val settings = BackupSettings(context)
        val rule = Rule("first", setOf("1", "2"), null, null, mobileData = true, from = null)
        assertEquals(listOf(rule), settings.rules)
        assertTrue(settings.enabled)
        assertEquals("me", settings.account)

        // Another server gets nothing until the user confirms it.
        Server.save(context, "https://other.example")
        assertFalse(BackupSettings(context).enabled)
        assertTrue(BackupSettings(context).rules.isEmpty())
        assertEquals(listOf(rule), BackupSettings(context).rulesFor("you"))
        settings.connect("you")
        assertEquals("you", BackupSettings(context).account)
        assertEquals(listOf(rule), BackupSettings(context).rules)

        old.edit().clear().commit()
        assertTrue(BackupSettings(context).rules.isEmpty())
    }

    @Test
    fun twoAccountsTakeTurnsOnOnePhone() {
        Server.save(context, "https://arciva.example")
        val settings = BackupSettings(context)
        val first = Rule("a", setOf("1"), "7", "Party", mobileData = true, from = null)
        settings.connect("me")
        settings.save("me", listOf(first))
        assertTrue(settings.enabled)
        settings.problem = "Something about my photos"

        // Somebody else sees the albums, and turns the backup on.
        assertEquals(listOf(first.copy(project = null, title = null)), settings.rulesFor("you"))
        assertNull(settings.seenBy("you").problem)
        settings.connect("you")
        assertEquals(listOf(first.copy(project = null, title = null)), settings.rules)
        assertNull(settings.problem)
        settings.save("you", listOf(Rule("b", setOf("2"), "8", "Alps", mobileData = false, from = null)))

        // The first account finds its rule again, but sends nothing before it turns the backup on.
        assertEquals(listOf(first), settings.rulesFor("me"))
        assertEquals("you", settings.account)
        // What somebody has imported from a card follows their own rules, whoever has the backup.
        assertFalse(settings.importsMobile("you"))
        assertTrue(settings.importsMobile("me"))
        settings.connect("me")
        assertEquals(listOf(first), BackupSettings(context).rules)
        assertEquals("Alps", settings.rulesFor("you").single().title)
    }

    /** Android does not let the app read these later, so they are copied. */
    @Test
    fun pickedFilesWaitAlsoAfterARestart() {
        val folder = TestCard.root(context).apply { mkdirs() }
        val content = ByteArray(5_000) { it.toByte() }
        File(folder, "picked.jpg").writeBytes(content)
        File(folder, "notes.txt").writeText("no photo")
        val uris = listOf("/picked.jpg", "/notes.txt").map { DocumentsContract.buildDocumentUri("${context.packageName}.testcard", it) }
        val choice = Rule("", emptySet(), "7", "Party", mobileData = true, from = null)
        assertEquals(1, PickedFiles(context).keep(uris, account, choice))
        folder.deleteRecursively()

        val files = PickedFiles(context)
        val waiting = files.waiting(account).single()
        assertEquals(listOf("picked.jpg", "7", "Party"), listOf(waiting.name, waiting.project, waiting.title))
        assertTrue(waiting.asked && waiting.mobileData)
        assertEquals(FileOrigin.PICKED, waiting.origin)
        assertArrayEquals(content, waiting.open().use { it.readBytes() })
        assertEquals(setOf(true), files.networks("https://arciva.example"))
        assertTrue(files.networks("https://arciva.exampl").isEmpty())

        val copies = File(context.noBackupFilesDir, "picked")
        assertEquals(1, copies.list()!!.size)
        files.forget(waiting.file as PickedFile, BackupLog(BackupDatabase.of(context), account))
        assertTrue(files.waiting(account).isEmpty())
        assertEquals(0, copies.list()!!.size)
    }

    private companion object {
        const val NAME = "upgrade-test.db"
    }
}
