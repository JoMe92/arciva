package io.github.jome92.arciva.backup

import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Cookies
import io.github.jome92.arciva.KnownFile
import io.github.jome92.arciva.library.Marks
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Uploads that bring the ID and the marks of the phone. */
class PhoneIdsTest {
    /** Like `BackupLibrary`, without a database: one row for each file. */
    private class Rows : PhoneLibrary {
        class Row(var id: String, var sha256: String? = null, var state: String = "here")

        val rows = mutableMapOf<String, Row>()
        val marks = mutableMapOf<Pair<String, String>, Marks>()
        val edited = mutableSetOf<String>()
        val asked = mutableListOf<Boolean>()

        override fun keepChecksum(file: SourceFile, sha256: String) { rows[file.key]?.sha256 = sha256 }
        override fun wish(file: SourceFile, sha256: String, project: String?) =
            rows[file.key]?.let { Wish(it.id, project?.let { project -> marks[file.key to project] }, file.key in edited) }
        override fun follow(file: SourceFile, sha256: String, known: KnownFile) { rows[file.key]?.let { follow(mapOf(it.id to known)) } }
        override fun follow(photos: Map<String, KnownFile>) {
            for ((id, known) in photos) rows.values.filter { it.id == id }.forEach {
                it.id = known.assetId ?: it.id
                it.state = known.state
            }
        }
        override fun checksums(all: Boolean): Map<String, String> {
            asked += all
            return rows.values.filter { it.sha256 != null && (all || it.state == "here") }.associate { it.id to it.sha256!! }
        }
    }

    private val server = MockWebServer()
    private val arciva = FakeArciva().apply { features += "phone-ids" }
    private val log = Log()
    private val library = Rows()
    private val photo = GalleryPhoto("a.jpg")
    private val sum = sha(photo.bytes)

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

    private fun run(vararg photos: GalleryPhoto = arrayOf(photo), project: String? = "7") {
        val rules = listOf(Rule("r", null, project, "Phone photos", mobileData = false, from = null))
        assertTrue(BackupRun(api, log, { BackupQueue.of(photos.toList(), rules).files }, false, { false }, library = library).run())
    }

    private fun row(id: String = PHONE_ID) = Rows.Row(id).also { library.rows["a.jpg"] = it }

    @Test
    fun `the upload brings the ID, the marks of its project and that edits follow`() {
        val row = row()
        library.marks["a.jpg" to "7"] = Marks(4, "Red", "picked", "2026-12-26T10:00:00Z")
        library.marks["a.jpg" to "8"] = Marks(1, "None", "none", "2026-12-26T10:00:00Z")
        library.edited += "a.jpg"
        run()
        val sent = arciva.announced.single()
        assertEquals(PHONE_ID, sent.getString("asset_id"))
        assertTrue(sent.getBoolean("edits_follow"))
        val marks = sent.getJSONObject("marks")
        assertEquals(setOf("rating", "color_label", "flag", "at"), marks.keys().asSequence().toSet())
        assertEquals(listOf(4, "Red", "picked"), listOf(marks.getInt("rating"), marks.getString("color_label"), marks.getString("flag")))
        assertEquals(listOf(PHONE_ID, sum, "present"), listOf(row.id, row.sha256, row.state))
    }

    @Test
    fun `nothing is said that is not there`() {
        row()
        run(project = null)
        val sent = arciva.announced.single()
        assertFalse(sent.has("marks") || sent.has("edits_follow"))
        library.rows.clear()
        val other = GalleryPhoto("without-a-row.jpg")
        run(photo, other)
        assertFalse(arciva.announced.last().has("asset_id"))
    }

    /** It gives the ID itself, and the phone follows. */
    @Test
    fun `an older server gets nothing new`() {
        arciva.features.clear()
        val row = row()
        library.edited += "a.jpg"
        run()
        assertFalse(arciva.announced.single().run { has("asset_id") || has("edits_follow") })
        assertEquals("1" to "present", row.id to row.state)
    }

    @Test
    fun `an ID that is taken becomes the one of the answer`() {
        arciva.taken += PHONE_ID
        val row = row()
        run()
        assertEquals("1" to "present", row.id to row.state)
    }

    @Test
    fun `an upload that began again keeps its ID`() {
        val row = row()
        arciva.breaksAfterPart = true
        try {
            run()
        } catch (_: java.io.IOException) {
            // The connection broke.
        }
        assertEquals(PHONE_ID to "here", row.id to row.state)
        log.uploads.clear()
        run()
        assertEquals(PHONE_ID to "present", row.id to row.state)
        assertEquals(listOf(PHONE_ID, PHONE_ID), arciva.announced.map { it.getString("asset_id") })
        assertEquals(1, arciva.stored.size)
    }

    @Test
    fun `a photo that the server has gets its ID without an upload`() {
        arciva.states[sum] = "present"
        val row = row()
        run()
        assertTrue(arciva.announced.isEmpty())
        assertEquals("photo-${sum.take(8)}" to "present", row.id to row.state)
    }

    @Test
    fun `a photo in the trash or deleted is not sent, and its row says so`() {
        for (state in listOf("trashed", "deleted")) {
            val photo = GalleryPhoto("$state.jpg")
            arciva.states[sha(photo.bytes)] = state
            val row = Rows.Row(PHONE_ID).also { library.rows[photo.key] = it }
            run(photo)
            assertEquals(state, row.state)
            assertEquals(if (state == "trashed") "photo-${sha(photo.bytes).take(8)}" else PHONE_ID, row.id)
        }
        assertTrue(arciva.announced.isEmpty())
    }

    /** Between the question and the upload, somebody has put it into the trash. */
    @Test
    fun `somebody else was faster`() {
        val row = row()
        arciva.before = { if (it.endsWith("/uploads/init")) arciva.states[sum] = "trashed" }
        run()
        assertTrue(arciva.stored.isEmpty())
        assertEquals("trashed", row.state)
    }

    /** The server has it with another ID than that of the upload. */
    private fun fromAComputer(state: String) {
        arciva.ids -= sum
        arciva.states[sum] = state
    }

    /** The ID of its upload counts for nothing. */
    @Test
    fun `somebody else brings it while it is sent`() {
        val row = row()
        arciva.before = { if (it.startsWith("/v1/uploads/$PHONE_ID")) fromAComputer("present") }
        run()
        assertEquals("photo-${sum.take(8)}" to "present", row.id to row.state)
    }

    @Test
    fun `somebody trashes it while it is sent`() {
        val row = row()
        arciva.before = { if (it.startsWith("/v1/uploads/$PHONE_ID")) fromAComputer("trashed") }
        run()
        assertEquals("photo-${sum.take(8)}" to "trashed", row.id to row.state)
    }

    @Test
    fun `marks that were never set are not mentioned`() {
        row()
        library.marks["a.jpg" to "7"] = Marks(4, null, null, "2026-12-26T10:00:00Z")
        run()
        assertEquals(setOf("rating", "at"), arciva.announced.single().getJSONObject("marks").keys().asSequence().toSet())
    }

    @Test
    fun `a file that the server has lost is sent again, once`() {
        val row = row()
        run()
        assertEquals(1, arciva.stored.size)
        run()
        assertEquals(1, arciva.stored.size)
        // As the interface or the daily question finds out.
        arciva.states.clear()
        row.state = "here"
        run()
        assertEquals(2, arciva.stored.size)
        assertEquals(PHONE_ID to "present", row.id to row.state)
    }

    /** The library did not know yet that the server has it, and the user has taken it out of the project. */
    @Test
    fun `a photo that is there does not come back into its project`() {
        val row = row()
        run()
        arciva.linked.clear()
        row.state = "here"
        run()
        assertEquals(emptyList<String>(), arciva.linked)
        assertEquals(1, arciva.stored.size)
        assertEquals("present", row.state)
        // The rule names another project now.
        arciva.projects += "8"
        run(project = "8")
        assertEquals(1, arciva.linked.size)
    }

    @Test
    fun `asks about photos from before`() {
        val row = row().apply { sha256 = sum }
        arciva.states[sum] = "present"
        assertTrue(PhoneLibrary.askAgain(api, library, all = true))
        assertEquals("photo-${sum.take(8)}" to "present", row.id to row.state)
        assertEquals(listOf(true), library.asked)
    }

    private companion object {
        const val PHONE_ID = "0b6f7f0e-8a51-4c1d-9d3e-2f1c7a9b0001"
    }
}
