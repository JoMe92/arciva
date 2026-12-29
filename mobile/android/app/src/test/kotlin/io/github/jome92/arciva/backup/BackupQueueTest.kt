package io.github.jome92.arciva.backup

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** A photo in the gallery of a phone. */
class GalleryPhoto(
    name: String,
    override val albumId: String = "cam",
    bytes: ByteArray = name.toByteArray(),
    override val folder: String? = if (albumId == "cam") "DCIM/Camera" else "Pictures/$albumId",
    override val added: Long = 1_000_000,
    override val version: String = "1",
) : Photo(name, bytes), GalleryFile {
    override val isCamera = albumId == "cam"
    override val origin = BackupQueue.originOf(folder)
}

class BackupQueueTest {
    private val camera = Rule("cam-rule", null, "7", "Phone photos", mobileData = false, from = 500_000)
    private val chats = Rule("chat-rule", setOf("chats"), null, null, mobileData = true, from = null)

    @Test
    fun `each photo finds its rule`() {
        val photos = listOf(
            GalleryPhoto("new.jpg"),
            GalleryPhoto("old.jpg", added = 1_000),
            GalleryPhoto("chat.jpg", "chats", added = 1_000),
            GalleryPhoto("other.jpg", "others"),
            GalleryPhoto("card.jpg", "party", folder = "DCIM/Arciva/Party/100"),
            GalleryPhoto("lost.jpg", "lost", folder = "DCIM/Arciva/Lost"),
        )
        val imports = listOf(ImportFolder("DCIM/Arciva/Party", "me", "9", "Party"))
        val queue = BackupQueue.of(photos, listOf(camera, chats), imports, importsMobile = true)
        assertEquals(listOf("new.jpg", "chat.jpg", "card.jpg"), queue.files.map(Queued::name))
        assertEquals(listOf("7", null, "9"), queue.files.map(Queued::project))
        assertEquals(listOf("cam-rule", "chat-rule", null), queue.files.map(Queued::rule))
        assertEquals(listOf(false, true, true), queue.files.map(Queued::mobileData))
        // Only the import of a card is wanted whatever has happened to the photo on the server.
        assertEquals(listOf(false, false, true), queue.files.map(Queued::asked))
        assertEquals(mapOf("cam-rule" to 1), queue.leftOut)
        assertEquals(2, queue.uncovered)
    }

    @Test
    fun `a photo that the user has taken out of a project is sent without it`() {
        val photos = listOf(GalleryPhoto("in.jpg"), GalleryPhoto("out.jpg"))
        val queue = BackupQueue.of(photos, listOf(camera)) { file, project -> file.name == "out.jpg" && project == "7" }
        assertEquals(listOf("7" to "Phone photos", null to null), queue.files.map { it.project to it.title })
        val other = BackupQueue.of(photos, listOf(camera.copy(project = "8"))) { _, project -> project == "7" }
        assertEquals(listOf("8", "8"), other.files.map(Queued::project))
    }

    @Test
    fun `a copy is of a camera only if its import says so`() {
        val rules = listOf(Rule("r", setOf("party"), null, null, false, null))
        fun originOf(folder: String, vararg imports: ImportFolder) =
            BackupQueue.of(listOf(GalleryPhoto("a.jpg", "party", folder = folder)), rules, imports.toList()).files.single().origin
        val card = ImportFolder("DCIM/Arciva/Party", "me", "9", "Party", isCard = true)
        assertEquals(FileOrigin.CARD, originOf("DCIM/Arciva/Party", card))
        assertEquals(FileOrigin.CARD, originOf("DCIM/Arciva/Party/DCIM/100_FUJI", card))
        // A project can have any name.
        assertEquals(FileOrigin.CARD, originOf("DCIM/Arciva/Camera/100", ImportFolder("DCIM/Arciva/Camera", "me", "9", "Camera", isCard = true)))
        // The card was in a phone.
        assertEquals(FileOrigin.FOLDER, originOf("DCIM/Arciva/Party/DCIM/Camera", card))
        assertEquals(FileOrigin.FOLDER, originOf("DCIM/Arciva/Party/Pictures/Screenshots/2024", card))
        // From the storage of the phone, or an earlier version, or nobody knows the import any more.
        assertEquals(FileOrigin.FOLDER, originOf("DCIM/Arciva/Party", ImportFolder("DCIM/Arciva/Party", "me", "9", "Party")))
        assertEquals(FileOrigin.FOLDER, originOf("DCIM/Arciva/Party"))
        assertEquals(FileOrigin.GALLERY, BackupQueue.originOf("DCIM/Arcivat"))
    }

    @Test
    fun `pictures that Arciva saved are backed up but are no photos of the phone`() {
        for (folder in listOf("Pictures/Arciva", "Movies/Arciva")) {
            val saved = GalleryPhoto("a.jpg", "saved", folder = folder)
            val file = BackupQueue.of(listOf(saved), listOf(Rule("r", setOf("saved"), "7", null, false, null))).files.single()
            assertEquals(FileOrigin.SAVED, file.origin)
            assertEquals("7", file.project)
        }
        assertEquals(FileOrigin.GALLERY, BackupQueue.originOf("Pictures/Arcivat"))
        assertEquals(FileOrigin.GALLERY, BackupQueue.originOf(null))
    }

    @Test
    fun `a file waits until it is where its rule wants it`() {
        val projects = Log()
        fun waits(entry: Entry?, rule: Rule = camera) =
            BackupQueue.isWaiting(BackupQueue.of(listOf(GalleryPhoto("a.jpg")), listOf(rule)).files.single(), entry, projects)
        assertTrue(waits(null))
        assertTrue(waits(Entry("0", Entry.DONE, project = "7")))
        assertTrue(waits(Entry("1", Entry.OPEN)))
        assertFalse(waits(Entry("1", Entry.FAILED, "bad")))
        assertFalse(waits(Entry("1", Entry.DONE, project = "7")))
        // Sent before the rule had a project, or while it had another one.
        assertTrue(waits(Entry("1", Entry.DONE)))
        assertTrue(waits(Entry("1", Entry.DONE, project = "8")))
        // Nothing leaves a project because of a rule.
        assertFalse(waits(Entry("1", Entry.DONE, project = "8"), camera.copy(project = null)))
        projects.keepGone("7")
        assertFalse(waits(Entry("1", Entry.DONE)))
    }

    @Test
    fun `a file that the server has lost is sent again`() {
        val sent = Entry("1", Entry.DONE, project = "7", sha256 = "s")
        fun waits(file: Queued, missing: Set<String>, entry: Entry = sent) = BackupQueue.isWaiting(file, entry, Log(), missing)
        val file = BackupQueue.of(listOf(GalleryPhoto("a.jpg")), listOf(camera)).files.single()
        assertTrue(waits(file, setOf("s")))
        assertFalse(waits(file, setOf("t")))
        assertFalse(waits(file, setOf("s"), Entry("1", Entry.FAILED, "bad", sha256 = "s")))
        // It would come back from the trash.
        val card = Queued(GalleryPhoto("a.jpg"), null, "7", null, mobileData = false, asked = true)
        assertFalse(waits(card, setOf("s")))
    }

    @Test
    fun `counts say what is left`() {
        val log = Log()
        val names = listOf("done", "new", "elsewhere", "bad", "large")
        val files = BackupQueue.of(names.map { GalleryPhoto(it) }, listOf(camera)).files
        val entries = mapOf(
            "done" to Entry("1", Entry.DONE, project = "7", doneAt = 50),
            "elsewhere" to Entry("1", Entry.DONE, project = "8", doneAt = 40),
            "bad" to Entry("1", Entry.FAILED, "It is broken."),
            "large" to Entry("1", Entry.FAILED, "The file is larger than 1 MB.", tooLarge = true),
        )
        val count = BackupCount.of(files, entries, log)
        assertEquals(listOf(5, 1, 2), listOf(count.photos, count.done, count.waiting))
        // The one that is elsewhere needs no bytes.
        assertEquals("new".length.toLong(), count.waitingBytes)
        assertEquals("bad" to "It is broken.", count.failed.single().let { it.first.name to it.second })
        assertEquals("large", count.tooLarge.single().name)
        assertEquals(50, count.lastAt)
    }

    @Test
    fun `it says why photos wait`() {
        fun why(network: Network, problem: String? = null, mobile: Boolean = false, connected: Boolean = true, permitted: Boolean = true, waiting: Int = 1) =
            Conditions(connected, permitted, problem, network).waitsFor(mobile, waiting)
        assertNull(why(Network.FREE))
        assertEquals("wifi", why(Network.METERED))
        assertEquals("wifi", why(Network.NONE))
        assertNull(why(Network.METERED, mobile = true))
        assertEquals("server", why(Network.NONE, mobile = true))
        assertEquals("server", why(Network.FREE, "no-connection"))
        assertEquals("no-library", why(Network.FREE, "no-library"))
        assertNull(why(Network.FREE, "no-library", waiting = 0))
        assertEquals("server", why(Network.FREE, "The server has too little free space."))
        assertEquals("signed-out", why(Network.METERED, "signed-out"))
        assertEquals("other-account", why(Network.FREE, "other-account", waiting = 0))
        assertEquals("permission", why(Network.FREE, "not-permitted", permitted = false))
        assertEquals("not-connected", why(Network.FREE, connected = false, permitted = false))
        assertNull(why(Network.NONE, waiting = 0))

        fun month(left: Long?, smallest: Long, network: Network = Network.METERED, isForbidden: Boolean = false) =
            Conditions(true, true, null, network, left, isForbidden).waitsFor(mobileData = true, waiting = 1, smallest)
        assertNull(month(null, 5))
        assertNull(month(9, 5))
        assertEquals("month", month(5, 9))
        assertEquals("month", month(0, 0))
        assertNull(month(0, 5, Network.FREE))
        assertEquals("wifi", month(0, 5, isForbidden = true))
    }

    @Test
    fun `it says when the Wi-Fi is the reason, and only then`() {
        fun why(network: Network, wifi: String?, mobile: Boolean = false, problem: String? = null, waiting: Int = 1) =
            Conditions(true, true, problem, network, wifi = wifi).waitsFor(mobile, waiting)
        for (reason in listOf(UncheckedWifi.NO_INTERNET, UncheckedWifi.UNKNOWN_SERVER)) {
            assertEquals(reason, why(Network.FREE, reason))
            // Work with mobile data also needs a network that Android has checked.
            assertEquals(reason, why(Network.FREE, reason, mobile = true))
            assertNull(why(Network.FREE, reason, waiting = 0))
            assertEquals("signed-out", why(Network.FREE, reason, problem = "signed-out"))
        }
        assertEquals("wifi-not-used", why(Network.METERED, UncheckedWifi.NOT_USED))
        // It is sent with mobile data.
        assertNull(why(Network.METERED, UncheckedWifi.NOT_USED, mobile = true))
        assertNull(why(Network.METERED, UncheckedWifi.NOT_USED, waiting = 0))
        // The Wi-Fi is fine, and the server does not answer.
        assertEquals("server", why(Network.FREE, null, problem = "no-connection"))
    }

    @Test
    fun `it knows when Android finds no internet in the Wi-Fi`() {
        val home = NetworkSeen(isFree = true, isChecked = false)
        val good = home.copy(isChecked = true)
        val mobile = NetworkSeen(isFree = false, isChecked = true, isWifi = false)
        fun reason(used: NetworkSeen?, others: List<NetworkSeen> = emptyList(), known: Boolean = true, sdk: Int = 35) =
            UncheckedWifi.reason(used, others, known, sdk)
        assertNull(reason(good, known = false, sdk = 26))
        assertNull(reason(home, sdk = 28))
        assertEquals("unknown-server", reason(home, known = false))
        assertEquals("no-internet", reason(home, sdk = 27))
        assertEquals("no-internet", reason(home, known = false, sdk = 26))
        // With a SIM card, Android uses mobile data then.
        assertEquals("wifi-not-used", reason(mobile, listOf(home)))
        assertNull(reason(mobile))
        assertNull(reason(mobile, listOf(good)))
        // The user has to log in there first, or it is metered as well.
        assertNull(reason(mobile, listOf(home.copy(wantsLogin = true))))
        assertNull(reason(mobile, listOf(home.copy(isFree = false))))
        assertNull(reason(null))
    }
}
