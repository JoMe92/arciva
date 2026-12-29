package io.github.jome92.arciva.backup

import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Cookies
import io.github.jome92.arciva.SentPhoto
import java.io.IOException
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** The rules of the backup against a server. */
class BackupRunTest {
    private val server = MockWebServer()
    private val arciva = FakeArciva()
    private var log = Log()
    private val photos = mutableListOf<GalleryPhoto>()
    private var rules = listOf(Rule("r", null, "7", "Phone photos", mobileData = false, from = null))
    private var metered = false
    private var left: Long? = null

    @Before
    fun start() {
        server.dispatcher = arciva
        server.start()
    }

    @After
    fun stop() = server.shutdown()

    private val api by lazy {
        val cookies = object : Cookies {
            override fun read() = "session=1"
            override fun write(header: String) = Unit
        }
        ArcivaApi("http://127.0.0.1:${server.port}", cookies)
    }

    private fun run(
        mobile: Boolean = false,
        imports: List<ImportFolder> = emptyList(),
        onProgress: (String, Long) -> Unit = { _, _ -> },
    ) = BackupRun(api, log, { BackupQueue.of(photos, rules, imports).files }, mobile, { metered }, { left }) { file, sent, _, _ ->
        onProgress(file.name, sent)
    }.run()

    private fun state(photo: Photo, state: String) { arciva.states[sha(photo.bytes)] = state }
    private fun linked(photo: Photo, project: String) = "$project/photo-${sha(photo.bytes).take(8)}"

    @Test
    fun sendsNewPhotosIntoTheProject() {
        photos += GalleryPhoto("a.jpg")
        assertTrue(run())
        assertEquals(listOf("/v1/projects/7/uploads/init"), arciva.paths)
        assertEquals("phone", arciva.announced.single().getString("source"))
        assertEquals("7", log.project("a.jpg"))
        assertTrue(run())
        assertEquals("nothing is sent twice", 1, arciva.announced.size)
    }

    /** Such as a database that is locked for a moment. Nobody knows then what the user has removed. */
    @Test
    fun sendsNothingWithoutTheLibraryAndGoesOnInTheNextRun() {
        photos += GalleryPhoto("a.jpg")
        val run = BackupRun(api, log, { throw LibraryUnreadable(IllegalStateException()) }, false, { false })
        assertThrows(LibraryUnreadable::class.java) { run.run() }
        assertTrue(arciva.paths.isEmpty() && arciva.announced.isEmpty())
        assertTrue(run())
        assertEquals(1, arciva.announced.size)
        assertEquals("7", log.project("a.jpg"))
    }

    @Test
    fun putsKnownPhotosIntoTheProjectWithoutTheirBytes() {
        photos += (1..3).map { GalleryPhoto("$it.jpg") }
        photos.forEach { state(it, "present") }
        assertTrue(run())
        assertEquals(photos.map { linked(it, "7") }, arciva.linked)
        assertTrue(arciva.announced.isEmpty())
        assertEquals(listOf("7", "7", "7"), photos.map { log.project(it.key) })
    }

    /** Also with an empty log, as on a new phone: the photo must not come back. */
    @Test
    fun leavesDeletedPhotosAlone() {
        photos += listOf(GalleryPhoto("trashed.jpg"), GalleryPhoto("deleted.jpg"))
        state(photos[0], "trashed")
        state(photos[1], "deleted")
        assertTrue(run())
        assertTrue(arciva.announced.isEmpty() && arciva.linked.isEmpty())
        assertEquals(2, log.finished.size)
        assertTrue(run())
        assertEquals("they do not wait again", 2, log.finished.size)
    }

    @Test
    fun aPhotoThatIsTrashedDuringTheRunStaysThere() {
        photos += GalleryPhoto("a.jpg")
        arciva.before = { path -> if (path.endsWith("/uploads/init")) state(photos[0], "trashed") }
        assertTrue(run())
        assertTrue("not completed", arciva.stored.isEmpty())
        assertEquals("trashed", arciva.states[sha(photos[0].bytes)])
        assertEquals(listOf("a.jpg"), log.finished)
    }

    /** A large film takes long, and a computer can be faster. */
    @Test
    fun aPhotoThatIsTrashedWhileItIsSentStaysThere() {
        photos += GalleryPhoto("a.jpg")
        arciva.before = { path -> if (path.startsWith("/v1/uploads/1")) state(photos[0], "trashed") }
        assertTrue(run())
        assertTrue("not completed", arciva.stored.isEmpty())
        assertEquals("trashed", arciva.states[sha(photos[0].bytes)])
        assertEquals(listOf("a.jpg"), log.finished)
    }

    @Test
    fun aPhotoThatIsDeletedForGoodWhileItIsSentIsNoFailure() {
        photos += GalleryPhoto("a.jpg")
        var sent = false
        arciva.before = { path ->
            if (path.startsWith("/v1/uploads/1")) state(photos[0], "present").also { sent = true }
            if (path == "/v1/uploads/check" && sent) state(photos[0], "deleted")
        }
        assertTrue(run())
        assertTrue("not completed", arciva.stored.isEmpty())
        assertEquals(listOf("a.jpg"), log.finished)
    }

    @Test
    fun aCopyOfACardThatIsTrashedWhileItIsSentStaysThere() {
        photos += GalleryPhoto("a.jpg", "card", folder = "DCIM/Arciva/Card")
        arciva.before = { path -> if (path.startsWith("/v1/uploads/1")) state(photos[0], "trashed") }
        assertTrue(run(imports = listOf(ImportFolder("DCIM/Arciva/Card", "me", null, null))))
        assertTrue("not completed", arciva.stored.isEmpty())
        assertEquals("trashed", arciva.states[sha(photos[0].bytes)])
    }

    /** Whoever chose a project that was there sees it as made, see `saveRule`. */
    @Test
    fun aProjectThatWasThereIsNotCreatedAgain() {
        rules = listOf(rules[0].copy(project = "deleted"))
        log.keepMade("deleted")
        photos += GalleryPhoto("a.jpg")
        assertTrue(run())
        assertTrue(arciva.created.isEmpty())
        assertEquals(setOf("deleted"), log.gone)
        assertEquals("the photo is in the library", 1, arciva.stored.size)
    }

    /** An older version may have taken the rule over from somebody else who has used this phone. */
    @Test
    fun aProjectOfAnotherAccountGetsNoPhotosAndIsNotCreated() {
        for ((name, isOnServer) in listOf("of-others" to true, "never-made" to false)) {
            log = Log()
            photos.clear()
            photos += listOf(GalleryPhoto("$name.jpg"), GalleryPhoto("$name-known.jpg"), GalleryPhoto("$name-chat.jpg", "chats"))
            state(photos[1], "present")
            rules = listOf(
                Rule("r", null, name, "Party", mobileData = false, from = null),
                Rule("c", setOf("chats"), "7", "Mine", mobileData = false, from = null),
            )
            BackupRun.doubt(log, setOf(name, "7"))
            assertTrue(run())
            assertTrue("$name $isOnServer", arciva.created.isEmpty())
            // The rule asks for another project, and the photos are in the library of who is logged in.
            assertEquals(setOf(name), log.gone)
            assertEquals(listOf(null, null, "7"), photos.map { log.project(it.key) })
            assertEquals(listOf("/v1/uploads/init", "/v1/projects/7/uploads/init"), arciva.paths)
            assertTrue(arciva.linked.none { it.startsWith(name) })
            assertTrue(log.failed.isEmpty())
            arciva.paths.clear()
        }
    }

    @Test
    fun theSamePhotoInTwoAlbumsGoesIntoBothProjects() {
        arciva.projects += "8"
        val bytes = ByteArray(2_000) { it.toByte() }
        photos += listOf(GalleryPhoto("a.jpg", bytes = bytes), GalleryPhoto("b.jpg", "chats", bytes))
        rules = rules + Rule("c", setOf("chats"), "8", null, mobileData = false, from = null)
        assertTrue(run())
        assertEquals(1, arciva.stored.size)
        assertEquals(listOf(linked(photos[1], "8")), arciva.linked)
        assertEquals(listOf("7", "8"), photos.map { log.project(it.key) })
    }

    @Test
    fun twoRulesWithDifferentNetworks() {
        photos += listOf(GalleryPhoto("camera.jpg"), GalleryPhoto("chat.jpg", "chats"))
        rules = rules + Rule("c", setOf("chats"), null, null, mobileData = true, from = null)
        metered = true
        assertFalse("the run for Wi-Fi sends nothing", run())
        assertTrue(arciva.announced.isEmpty())
        assertTrue(run(mobile = true))
        assertEquals(listOf("chat.jpg"), log.finished)

        metered = false
        assertTrue(run())
        assertEquals(listOf("chat.jpg", "camera.jpg"), log.finished)
        assertEquals(2, arciva.announced.size)
    }

    @Test
    fun aFileStopsWhenTheNetworkChanges() {
        val film = GalleryPhoto("film.mp4", bytes = ByteArray(3_000_000) { (it % 251).toByte() })
        photos += film
        var sent = 0L
        assertFalse(
            run { _, bytes ->
                sent = bytes
                if (bytes > 500_000) metered = true
            },
        )
        assertTrue("stopped after $sent", sent < 1_000_000)
        assertTrue(log.finished.isEmpty() && log.failed.isEmpty() && arciva.stored.isEmpty())
        // Mobile data does not take it over.
        assertTrue(run(mobile = true))
        assertTrue(arciva.stored.isEmpty())

        metered = false
        // The server may still be busy with the first part.
        val done = (1..20).any {
            try {
                run()
            } catch (_: IOException) {
                Thread.sleep(100)
                false
            }
        }
        assertTrue(done)
        assertArrayEquals(film.bytes, arciva.stored.single())
        assertEquals("one announcement", 1, arciva.announced.size)
    }

    @Test
    fun anAlbumMovesToAnotherRule() {
        arciva.projects += "8"
        photos += listOf(GalleryPhoto("a.jpg"), GalleryPhoto("b.jpg"))
        assertTrue(run())
        state(photos[1], "trashed")
        rules = listOf(rules[0].copy(albums = emptySet()), Rule("s", setOf("cam"), "8", null, mobileData = false, from = null))
        assertTrue(run())
        assertEquals("only put there", 2, arciva.stored.size)
        assertEquals(listOf(linked(photos[0], "8")), arciva.linked)
        assertEquals("8", log.project("a.jpg"))
        // Without a project, everything stays where it is.
        rules = listOf(rules[1].copy(project = null))
        val finished = log.finished.size
        assertTrue(run())
        assertEquals(finished, log.finished.size)
    }

    @Test
    fun createsAProjectOnce() {
        rules = listOf(rules[0].copy(project = "new"))
        photos += GalleryPhoto("a.jpg")
        assertTrue(run())
        assertEquals(listOf("new"), arciva.created)
        assertEquals("new", log.project("a.jpg"))

        // The user deletes it.
        arciva.projects -= "new"
        photos += listOf(GalleryPhoto("b.jpg"), GalleryPhoto("c.jpg"), GalleryPhoto("known.jpg"))
        state(photos[3], "present")
        assertTrue(run())
        assertEquals("it does not come back", listOf("new"), arciva.created)
        assertEquals(setOf("new"), log.gone)
        assertEquals("the photos are in the library", 3, arciva.stored.size)
        assertEquals(listOf(null, null, null), listOf("b.jpg", "c.jpg", "known.jpg").map(log::project))
        assertTrue(run())

        // With another project, all of them follow.
        arciva.projects += "8"
        rules = listOf(rules[0].copy(project = "8"))
        assertTrue(run())
        assertEquals(photos.map { linked(it, "8") }.toSet(), arciva.linked.toSet())
        assertEquals(3, arciva.stored.size)
    }

    @Test
    fun aProjectWithoutATitleIsNotCreated() {
        rules = listOf(rules[0].copy(project = "unknown", title = null))
        photos += GalleryPhoto("a.jpg")
        assertTrue(run())
        assertTrue(arciva.created.isEmpty())
        assertEquals(setOf("unknown"), log.gone)
        assertEquals(1, arciva.stored.size)
    }

    /** The log is the one of the account, so the new account gets everything, but not that project. */
    @Test
    fun anotherAccountStartsAnew() {
        photos += GalleryPhoto("a.jpg")
        assertTrue(run())
        log = Log()
        arciva.states.clear()
        rules = listOf(rules[0].copy(project = "of-others"))
        assertTrue(run())
        assertEquals(2, arciva.stored.size)
        assertEquals(setOf("of-others"), log.gone)
        assertEquals("/v1/uploads/init", arciva.paths.last())
    }

    @Test
    fun aPhotoThatIsDeletedDuringTheRunHoldsUpNothing() {
        photos += listOf(GalleryPhoto("a.jpg"), GalleryPhoto("b.jpg"))
        photos.forEach { state(it, "present") }
        arciva.before = { path -> if (path.endsWith("/assets:link")) state(photos[0], "deleted") }
        assertTrue(run())
        assertEquals(listOf(linked(photos[1], "7")), arciva.linked)
        assertEquals(listOf("a.jpg", "b.jpg"), log.finished.sorted())
        assertTrue(log.gone.isEmpty())
    }

    @Test
    fun copiesOfCardsKeepTheirProject() {
        arciva.features += "upload-sources"
        photos += GalleryPhoto("a.jpg", "party", folder = "DCIM/Arciva/Party")
        state(photos[0], "trashed")
        assertTrue(run(imports = listOf(ImportFolder("DCIM/Arciva/Party", "me", "9", "Party", isCard = true))))
        // The user has asked for this import.
        assertEquals(listOf("/v1/projects/9/uploads/init"), arciva.paths)
        assertEquals("not-phone", arciva.announced.single().getString("source"))
        assertEquals(listOf("9"), arciva.created)
    }

    /** Otherwise "Without phone photos" would hide the export of a photo of a camera. */
    @Test
    fun picturesThatArcivaSavedAreNoPhotosOfThePhone() {
        arciva.features += "upload-sources"
        photos += GalleryPhoto("export.jpg", "saved", folder = "Pictures/Arciva")
        rules = listOf(rules[0].copy(albums = setOf("saved")))
        assertTrue(run())
        assertEquals("unknown", arciva.announced.single().getString("source"))
        assertEquals("7", log.project("export.jpg"))
    }

    @Test
    fun marksPhotosFromBeforeOnce() {
        photos += listOf(
            GalleryPhoto("a.jpg"),
            GalleryPhoto("changed.jpg", version = "2"),
            GalleryPhoto("card.jpg", "party", folder = "DCIM/Arciva/Party"),
            GalleryPhoto("export.jpg", "saved", folder = "Pictures/Arciva"),
        )
        for (name in listOf("a.jpg", "changed.jpg", "card.jpg", "export.jpg", "gone.jpg")) {
            log.sentByPhone += SentFile(name, "1", SentPhoto("id-$name", "0"))
        }
        arciva.saysFeatures = false
        BackupRun.mark(api, log, photos)
        assertFalse("an older server is asked again", log.marked)
        arciva.saysFeatures = true
        BackupRun.mark(api, log, photos)
        assertFalse(log.marked)
        arciva.features += "photo-source"
        BackupRun.mark(api, log, photos)
        BackupRun.mark(api, log, photos)
        assertTrue(log.marked)
        assertEquals(listOf("id-a.jpg"), arciva.marked)
        assertFalse("this server does not know the other question", log.seen)
    }

    @Test
    fun saysOnceWhichPhotosWereThereBefore() {
        photos += listOf(GalleryPhoto("a.jpg"), GalleryPhoto("changed.jpg", version = "2"), GalleryPhoto("card.jpg", "party", folder = "DCIM/Arciva/Party"))
        for ((number, name) in listOf("a.jpg", "changed.jpg", "card.jpg").withIndex()) {
            val before = GalleryPhoto(name)
            log.keepChecksum(before, Checksum("$number", 1))
            log.finish(before, null)
        }
        // An app of version 0.53 has told already what it has sent.
        log.marked = true
        arciva.features += listOf("photo-source", "upload-sources")
        BackupRun.mark(api, log, photos)
        BackupRun.mark(api, log, photos)
        assertTrue(log.seen)
        assertEquals(listOf("0"), arciva.seen)
        assertTrue(arciva.marked.isEmpty())
    }

    @Test
    fun `sends with mobile data only what fits into the month`() {
        rules = listOf(Rule("r", null, "7", "Phone photos", mobileData = true, from = null))
        metered = true
        photos += listOf(
            GalleryPhoto("first.jpg", bytes = ByteArray(600) { 1 }),
            GalleryPhoto("second.jpg", bytes = ByteArray(600) { 2 }),
            GalleryPhoto("film.mp4", bytes = ByteArray(5_000) { 3 }),
        )
        left = 1_000
        assertTrue(run(mobile = true) { _, sent -> if (sent == 600L) left = left!! - 600 })
        // The second one would have fitted alone, and the film never.
        assertEquals(1, arciva.announced.size)
        left = 0
        assertTrue(run(mobile = true))
        assertEquals(1, arciva.announced.size)

        metered = false
        left = null
        assertTrue(run())
        assertEquals(3, arciva.announced.size)
    }

    @Test
    fun `stops in the middle of a file when the month is used up`() {
        rules = listOf(Rule("r", null, "7", "Phone photos", mobileData = true, from = null))
        photos += GalleryPhoto("film.mp4", bytes = ByteArray(3_000_000) { (it % 251).toByte() })
        left = 4_000_000
        assertFalse(run(mobile = true) { _, sent -> if (sent > 500_000) left = 0 })
        left = null
        assertTrue(run())
        assertEquals(1, arciva.announced.size)
    }
}
