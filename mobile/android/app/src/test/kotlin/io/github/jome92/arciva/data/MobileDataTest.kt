package io.github.jome92.arciva.data

import io.github.jome92.arciva.offline.AnswerStore
import io.github.jome92.arciva.offline.AskedPictures
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private const val MB = 1_000_000L

class MobileDataTest {
    private class Memory : DataMemory {
        override var choice = Choice.LISTS
        override var limit = MobileData.USUAL_LIMIT
        override var month = ""
        override var total = 0L
        override var pictures = 0L
        override var uploads = 0L
        override var counted = 0L
        override var wasMetered = false
    }

    private val memory = Memory()
    private var network = NetworkNow(connected = true, metered = true, saver = false)
    private var counted = 40 * MB
    private var now = 1_000L
    private var month = "2026-12"
    private var changes = 0
    private val data = MobileData(memory, { network }, { counted }, { now }, { month }) { changes++ }

    private val wifi = NetworkNow(connected = true, metered = false, saver = false)
    private val mobile = NetworkNow(connected = true, metered = true, saver = false)
    private fun state() = data.status().let { it.state to it.reason }

    @Test
    fun `the choice and the network decide together`() {
        assertEquals(State.SAVING to "metered", state())
        data.choose(Choice.NOTHING, null)
        assertEquals(State.NONE to "choice", state())
        data.choose(Choice.EVERYTHING, null)
        assertEquals(State.FULL to null, state())
        data.choose(Choice.PICTURES, null)
        assertEquals(State.FULL to null, state())
        for (choice in Choice.entries) {
            data.choose(choice, null)
            network = wifi
            assertEquals(State.FULL to null, state())
            network = NetworkNow(connected = false, metered = false, saver = false)
            assertEquals(State.NONE to "no-connection", state())
            network = NetworkNow(connected = true, metered = true, saver = true)
            assertEquals(if (choice == Choice.NOTHING) State.NONE to "choice" else State.SAVING to "saver", state())
        }
    }

    @Test
    fun `a network that is gone does not count although Android still names it`() {
        for (isMetered in listOf(true, false, null)) {
            assertFalse(networkOf("wifi", lost = "wifi", isMetered, saver = false).connected)
        }
        assertFalse(networkOf(null, lost = null, isMetered = null, saver = false).connected)
        assertTrue(networkOf("wifi", lost = null, isMetered = false, saver = false).connected)
    }

    /** The app may hear late that there is a new network. Until then, `lost` is the one before. */
    @Test
    fun `the next network counts at once with what it costs`() {
        assertEquals(mobile, networkOf("mobile", lost = "wifi", isMetered = true, saver = false))
        assertEquals(wifi, networkOf("other wifi", lost = "wifi", isMetered = false, saver = false))
        assertEquals(mobile, networkOf("unknown", lost = "wifi", isMetered = null, saver = false))
    }

    @Test
    fun `the rules for mobile data hold before Android tells of the new network`() {
        network = networkOf("wifi", lost = "wifi", isMetered = false, saver = false)
        data.choose(Choice.NOTHING, null)
        assertEquals(State.NONE to "no-connection", state())
        network = networkOf("mobile", lost = "wifi", isMetered = true, saver = false)
        assertEquals(State.NONE to "choice", state())
        assertEquals(0L, data.left())
        assertFalse(data.lets(Weight.SMALL, "/v1/projects"))
        assertEquals("choice", data.whyNot(isAsked = true, pastLimit = true))
        // The amount of the month holds as well, and the bytes count for it.
        data.choose(Choice.PICTURES, 100 * MB)
        counted += 100 * MB
        assertEquals(State.SAVING to "month", state())
        assertEquals(0L, data.left())
        assertEquals(100 * MB, data.status().total)
    }

    @Test
    fun `only what crosses a metered network counts for the month`() {
        data.choose(Choice.PICTURES, 100 * MB)
        // From before the first look.
        assertEquals(0, data.status().total)
        counted += 30 * MB
        assertEquals(30 * MB, data.status().total)
        network = wifi
        counted += 10 * MB
        // It was still mobile data until now.
        data.look()
        counted += 900 * MB
        network = mobile
        assertEquals(40 * MB, data.status().total)
        counted += 60 * MB
        assertEquals(State.SAVING to "month", state())
        month = "2027-01"
        assertEquals(State.FULL to null, state())
    }

    @Test
    fun `the amount of the month counts with the Data Saver too`() {
        data.choose(Choice.PICTURES, 100 * MB)
        network = NetworkNow(connected = true, metered = true, saver = true)
        assertEquals(State.SAVING to "saver", state())
        assertEquals(false, data.isUsedUp)
        data.addPicture(100 * MB)
        assertEquals(State.SAVING to "month", state())
        assertEquals(true, data.isUsedUp)
        // Somebody who allows it for a while has been told so before.
        data.allow(15, null)
        assertEquals(false, data.isUsedUp)
        data.allow(null, null)
        // Without an amount, there is nothing to use up.
        data.choose(Choice.LISTS, null)
        assertEquals(false, data.isUsedUp)
    }

    @Test
    fun `goes on after the phone was started again`() {
        data.look()
        counted += 5 * MB
        data.look()
        counted = 2 * MB
        assertEquals(7 * MB, data.status().total)
    }

    @Test
    fun `counts itself if Android does not`() {
        counted = -1
        data.addPicture(2 * MB)
        data.addUpload(3 * MB)
        network = wifi
        data.addPicture(9 * MB)
        val status = data.status()
        assertEquals(listOf(5 * MB, 2 * MB, 3 * MB), listOf(status.total, status.pictures, status.uploads))
    }

    @Test
    fun `believes Android if it knows of more`() {
        data.correct(80 * MB)
        assertEquals(80 * MB, data.status().total)
        data.correct(10 * MB)
        assertEquals(80 * MB, data.status().total)
    }

    @Test
    fun `mobile data can be allowed for a while`() {
        data.allow(15, null)
        assertEquals(State.FULL to null, state())
        now += 15 * 60_000
        assertEquals(State.SAVING to "metered", state())

        data.allow(null, "trip")
        assertEquals("trip", data.status().allowed?.project)
        network = wifi
        data.look()
        network = mobile
        // Another network, for example that of a hotel, has to be allowed again.
        assertEquals(State.SAVING to "metered", state())

        data.choose(Choice.NOTHING, null)
        data.allow(15, null)
        assertEquals(State.NONE to "choice", state())
    }

    @Test
    fun `the backup follows its rules until the month is used up`() {
        assertNull(data.left())
        data.choose(Choice.PICTURES, 100 * MB)
        data.look()
        counted += 70 * MB
        assertEquals(30 * MB, data.left())
        counted += 70 * MB
        assertEquals(0L, data.left())
        network = wifi
        assertNull(data.left())
        network = mobile
        data.choose(Choice.NOTHING, null)
        assertEquals(0L, data.left())
    }

    @Test
    fun `something large needs room`() {
        assertEquals(false to "metered", data.may(1))
        data.choose(Choice.PICTURES, 100 * MB)
        assertEquals(true to null, data.may(99 * MB))
        assertEquals(false to "month", data.may(101 * MB))
        data.allow(15, null)
        assertEquals(true to null, data.may(101 * MB))
        network = wifi
        assertEquals(true to null, data.may(9_000 * MB))
    }

    @Test
    fun `tells only what is new`() {
        data.look()
        val before = changes
        counted += MB
        data.look()
        assertEquals(before, changes)
        network = wifi
        data.look()
        assertEquals(before + 1, changes)
    }

    @Test
    fun `tells when the month is used up in the middle of loading`() {
        data.choose(Choice.PICTURES, 10 * MB)
        val before = changes
        data.addPicture(4 * MB)
        data.addUpload(4 * MB)
        assertEquals(before, changes)
        data.addPicture(3 * MB)
        assertEquals(State.SAVING to "month", state())
        assertEquals(before + 1, changes)
        // Once is enough.
        data.addPicture(MB)
        data.look()
        assertEquals(before + 1, changes)
    }

    @Test
    fun `tells when lists use up the month`() {
        data.choose(Choice.PICTURES, 10 * MB)
        val before = changes
        counted += 11 * MB
        // As the question before a picture.
        assertEquals(State.SAVING, data.look().state)
        assertEquals(before + 1, changes)
    }

    @Test
    fun `what is allowed for a project is for its pictures only, and ends with the page`() {
        data.allow(null, "one")
        assertEquals(State.FULL to null, state())
        assertEquals(false to "metered", data.may(5))
        assertFalse(data.lets(Weight.LARGE, "/v1/uploads/a"))
        assertTrue(data.lets(Weight.PART, "/v1/assets/a/region"))
        data.forgetPage()
        assertEquals(State.SAVING to "metered", state())
        // The user has seen a time for this one.
        data.allow(15, null)
        data.forgetPage()
        assertEquals(State.FULL to null, state())
        assertTrue(data.may(null).first)
    }

    @Test
    fun `asks if nobody knows the size, and there is an amount for the month`() {
        data.choose(Choice.PICTURES, 100 * MB)
        assertEquals(true to null, data.may(MB))
        assertEquals(false to "unknown", data.may(null))
        data.choose(Choice.EVERYTHING, null)
        assertEquals(true to null, data.may(null))
        data.choose(Choice.LISTS, null)
        assertEquals(false to "metered", data.may(null))
    }

    @Test
    fun `lets out something large only with a permission for it`() {
        val film = "/v1/assets/a/video"
        assertTrue(data.lets(Weight.SMALL, "/v1/projects"))
        assertFalse(data.lets(Weight.PART, "/v1/assets/a/region"))
        assertFalse(data.lets(Weight.LARGE, film))
        val permit = data.permits.add(listOf(film))
        assertTrue(data.lets(Weight.LARGE, film))
        assertFalse(data.lets(Weight.LARGE, "/v1/assets/b/video"))
        data.permits.end(permit)
        assertFalse(data.lets(Weight.LARGE, film))

        // A download is there once, and goes on without the page.
        data.permits.add(listOf(film), once = true)
        assertTrue(data.permits.take(film))
        assertFalse(data.permits.take(film))
        data.permits.add(listOf("/v1/uploads/"))
        assertTrue(data.lets(Weight.LARGE, "/v1/uploads/a"))
        data.choose(Choice.NOTHING, null)
        assertFalse(data.lets(Weight.LARGE, "/v1/uploads/a"))
        assertFalse(data.lets(Weight.SMALL, "/v1/projects"))
        network = wifi
        assertTrue(data.lets(Weight.LARGE, film))
    }

    @Test
    fun `work without the interface goes on only as far as the user has said`() {
        assertEquals("wifi", data.whyNot(isAsked = false, pastLimit = false))
        assertNull(data.whyNot(isAsked = true, pastLimit = false))
        data.choose(Choice.PICTURES, 10 * MB)
        assertNull(data.whyNot(isAsked = false, pastLimit = false))
        counted += 11 * MB
        assertEquals("month", data.whyNot(isAsked = true, pastLimit = false))
        assertNull(data.whyNot(isAsked = true, pastLimit = true))
        data.choose(Choice.NOTHING, null)
        assertEquals("choice", data.whyNot(isAsked = true, pastLimit = true))
        network = wifi
        assertNull(data.whyNot(isAsked = false, pastLimit = false))
    }

    @Test
    fun `counts no upload backwards`() {
        val counter = UploadCounter(data::addUpload)
        counter.note("a", 0)
        counter.note("a", 5 * MB)
        // It broke off, and the server has less than was sent.
        counter.note("a", 3 * MB)
        counter.note("a", 6 * MB)
        assertEquals(8 * MB, data.status().uploads)
        // The rest of a file from an earlier run.
        counter.note("b", 4 * MB)
        counter.note("b", 5 * MB)
        assertEquals(9 * MB, data.status().uploads)
    }

    @Test
    fun `whole projects do not use what is allowed for some minutes`() {
        assertFalse(data.mayFill)
        data.allow(15, null)
        assertEquals(State.FULL to null, state())
        assertFalse(data.mayFill)
        network = wifi
        assertTrue(data.mayFill)
    }

    @Test
    fun `a download that begins on Wi-Fi does not go on with mobile data`() {
        val film = "/v1/assets/a/video"
        network = wifi
        assertEquals(MobileData.Download.ONLY_FREE, data.download(film, 5 * MB))
        data.choose(Choice.EVERYTHING, null)
        assertEquals(MobileData.Download.ANY_NETWORK, data.download(film, 5 * MB))
        assertEquals(0, data.status().total)
    }

    @Test
    fun `a download with mobile data needs a yes, and counts`() {
        val film = "/v1/assets/a/video"
        assertEquals(MobileData.Download.ASK, data.download(film, 5 * MB))
        data.permits.add(listOf(film), once = true)
        assertEquals(MobileData.Download.ANY_NETWORK, data.download(film, 5 * MB))
        assertEquals(5 * MB, data.status().total)
        assertEquals("only once", MobileData.Download.ASK, data.download(film, 5 * MB))
        data.choose(Choice.PICTURES, 100 * MB)
        assertEquals("fits", MobileData.Download.ANY_NETWORK, data.download(film, 5 * MB))
        assertEquals("unknown size", MobileData.Download.ASK, data.download(film, null))
        data.choose(Choice.NOTHING, null)
        data.permits.add(listOf(film), once = true)
        assertEquals(MobileData.Download.ASK, data.download(film, 5 * MB))
    }

    @Test
    fun `pictures that could not be kept cost nothing`() {
        var space = AnswerStore.LEAST_SPACE + 1
        val asked = mutableListOf<String>()
        val work = AskedPictures(data, { space }) { asked += it; true }
        work.load("a")
        assertFalse(work.isFull)
        space = AnswerStore.LEAST_SPACE
        work.load("b")
        assertEquals(listOf("a"), asked)
        assertTrue(work.isFull)
        assertEquals(1 to 0, work.loaded to work.failed)
    }
}
