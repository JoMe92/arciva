package io.github.jome92.arciva

import android.content.Context
import android.content.Intent
import android.provider.DocumentsContract
import android.util.AndroidRuntimeException
import android.webkit.CookieManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequest
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.workDataOf
import io.github.jome92.arciva.backup.BackupFiles
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.BackupWork
import io.github.jome92.arciva.backup.BackupWorker
import io.github.jome92.arciva.backup.Conditions
import io.github.jome92.arciva.backup.Rule
import io.github.jome92.arciva.backup.ServerPause
import io.github.jome92.arciva.card.CardImport
import io.github.jome92.arciva.card.CardSettings
import io.github.jome92.arciva.card.CardWorker
import io.github.jome92.arciva.library.LibraryDatabase
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** How long the backup waits for a server that was not there, and what ends that. */
@RunWith(AndroidJUnit4::class)
class PauseTest {
    private val context: Context = InstrumentationRegistry.getInstrumentation().targetContext
    private val work = WorkManager.getInstance(context)
    private val server = MockWebServer()
    private val asked = CopyOnWriteArrayList<String>()

    /** Whether it answers as another server, which is the same as none. */
    @Volatile
    private var isAway = true

    @Volatile
    private var status = 200

    /** Who is logged in, as the server knows it. */
    @Volatile
    private var account: String? = "me"

    @Volatile
    private var delayMs = 0L

    @Before
    fun start() {
        TestWifi.waitUntilReady()
        tidy()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val json = MockResponse().setHeader("Content-Type", "application/json")
                val path = request.path!!.substringBefore('?')
                asked += path
                Thread.sleep(delayMs)
                return when {
                    path == "/health" -> json.setBody("""{"ok": ${!isAway}}""")
                    status != 200 -> json.setResponseCode(status).setBody("""{"detail": "Too much to do."}""")
                    path == "/auth/me" && account != null -> json.setBody("""{"id": "$account"}""")
                    else -> json.setResponseCode(500).setBody("{}")
                }
            }
        }
        server.start()
        login("me")
        Server.save(context, "http://127.0.0.1:${server.port}")
        BackupSettings(context).connect("me", listOf(Rule("r", setOf("nothing"), null, null, false, null)))
    }

    private fun tidy() {
        for (name in NAMES) work.cancelUniqueWork(name).result.get()
        // A run that was stopped still reads the gallery to its end. The next one would wait for it.
        val end = System.currentTimeMillis() + 60_000
        while (BackupWork.turn.isTaken && System.currentTimeMillis() < end) Thread.sleep(50)
        assertFalse("A run of before still goes on", BackupWork.turn.isTaken)
        work.pruneWork().result.get()
        CardSettings(context).current = null
        TestCard.root(context).deleteRecursively()
        Server.save(context, null)
        Server.forgetAnswers()
        WebCookies.open = CookieManager::getInstance
        logout()
        context.getSharedPreferences("backup", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @After
    fun stop() {
        tidy()
        server.shutdown()
    }

    private val origin get() = "http://127.0.0.1:${server.port}"

    private fun login(who: String) {
        account = who
        WebCookies(context, origin).write("session=$who; HttpOnly; Path=/; Max-Age=3600")
        assertEquals("session=$who", WebCookies(context, origin).read())
    }

    private fun logout() {
        val isDone = CountDownLatch(1)
        // It needs a thread with a looper.
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            CookieManager.getInstance().removeAllCookies { isDone.countDown() }
        }
        assertTrue(isDone.await(10, TimeUnit.SECONDS))
    }

    private fun open(name: String) = work.getWorkInfosForUniqueWork(name).get().filterNot { it.state.isFinished }

    /** Minutes until the next try, once there is only one that waits. */
    private fun waiting(name: String): Pair<WorkInfo, Double> {
        val end = System.currentTimeMillis() + 30_000
        while (System.currentTimeMillis() < end) {
            val info = open(name).singleOrNull()
            val minutes = info?.let { (it.nextScheduleTimeMillis - System.currentTimeMillis()) / 60_000.0 }
            if (asked.isNotEmpty() && info?.state == WorkInfo.State.ENQUEUED && minutes!! > 0) return info to minutes
            Thread.sleep(50)
        }
        throw AssertionError("Nothing waits: ${work.getWorkInfosForUniqueWork(name).get()}, $asked")
    }

    private val problem get() = BackupSettings(context).problem

    private fun waitFor(what: String, isSo: () -> Boolean) {
        val end = System.currentTimeMillis() + 30_000
        while (!isSo() && System.currentTimeMillis() < end) Thread.sleep(50)
        assertTrue("$what: $asked", isSo())
    }

    /** As if it had already waited as long as it may. */
    private fun begin(name: String, request: OneTimeWorkRequest.Builder) {
        val paused = request.setInputData(workDataOf(ServerPause.PAUSED to true)).build()
        work.enqueueUniqueWork(name, ExistingWorkPolicy.REPLACE, paused).result.get()
    }

    private fun pauseBackup(): WorkInfo {
        begin(BackupSchedule.RUN, OneTimeWorkRequestBuilder<BackupWorker>())
        val (info, minutes) = waiting(BackupSchedule.RUN)
        assertEquals(30.0, minutes, 0.6)
        assertEquals(Conditions.NO_CONNECTION, problem)
        return info
    }

    /** The run ends by itself, with one behind it, and a photo that comes meanwhile does not change that. */
    @Test
    fun waitsHalfAnHourForAServerThatIsAway() {
        val info = pauseBackup()
        val before = work.getWorkInfosForUniqueWork(BackupSchedule.RUN).get().filter { it.id != info.id }
        assertTrue("$before", before.all { it.state == WorkInfo.State.SUCCEEDED })
        BackupSchedule.run(context)
        Thread.sleep(2_000)
        assertEquals(info.id, waiting(BackupSchedule.RUN).first.id)
    }

    @Test
    fun beginsWithAShortPause() {
        BackupSchedule.run(context)
        assertTrue(waiting(BackupSchedule.RUN).second <= 0.51)
    }

    /** The server is there and has a problem. Then WorkManager counts, from the beginning. */
    @Test
    fun countsAsUsualIfTheServerHasAProblem() = countsAsUsual(503)

    /** With 507, there is no space left. That an upload ends like this is in `SenderTest`. */
    @Test
    fun countsAsUsualIfTheServerIsFull() = countsAsUsual(507)

    private fun countsAsUsual(answer: Int) {
        isAway = false
        status = answer
        begin(BackupSchedule.RUN, OneTimeWorkRequestBuilder<BackupWorker>())
        val (info, minutes) = waiting(BackupSchedule.RUN)
        assertEquals(1, info.runAttemptCount)
        assertTrue("$minutes", minutes <= 0.51)
        assertEquals("Too much to do.", problem)
    }

    @Test
    fun beginsAtOnceWhenSomebodyOpensTheApp() {
        pauseBackup()
        isAway = false
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        try {
            // The page asks the server as well, but only a run changes this.
            waitFor("run") { problem != Conditions.NO_CONNECTION }
        } finally {
            TestWifi.shell("input keyevent KEYCODE_HOME")
        }
    }

    @Test
    fun beginsAtOnceWithBackUpNow() {
        pauseBackup()
        isAway = false
        asked.clear()
        BackupSchedule.run(context, ExistingWorkPolicy.REPLACE)
        waitFor("run") { "/auth/me" in asked }
    }

    @Test
    fun whatRunsGoesOnWhenSomebodyOpensTheApp() {
        BackupSchedule.endPauses(context)
        assertEquals(emptyList<WorkInfo>(), open(BackupSchedule.RUN))
        assertTrue(BackupWork.turn.takeFirst { false })
        try {
            BackupSchedule.run(context)
            waitFor("running") { open(BackupSchedule.RUN).singleOrNull()?.state == WorkInfo.State.RUNNING }
            val id = open(BackupSchedule.RUN).single().id
            BackupSchedule.endPauses(context)
            assertEquals(listOf(id), open(BackupSchedule.RUN).map { it.id })
        } finally {
            BackupWork.turn.leave()
        }
    }

    @Test
    fun theImportOfACardWaitsNoLonger() {
        File(TestCard.root(context), "DCIM").apply { mkdirs() }.resolve("IMG_1.JPG").writeBytes(ByteArray(100))
        val tree = "${DocumentsContract.buildTreeDocumentUri("${context.packageName}.testcard", "/")}"
        CardSettings(context).current = CardImport(tree, "Card", "me", null, null, copy = false, folder = "Card", photos = 1)
        begin(CardWorker.RUN, OneTimeWorkRequestBuilder<CardWorker>())
        assertEquals(30.0, waiting(CardWorker.RUN).second, 0.6)
        isAway = false
        asked.clear()
        BackupSchedule.endPauses(context)
        waitFor("run") { "/auth/me" in asked }
    }

    private fun turnOff() {
        BackupSettings(context).disconnect()
        BackupSchedule.update(context)
        waitFor("off") { open(BackupSchedule.RUN).isEmpty() }
    }

    /** Neither does opening the app start a backup that is off. */
    @Test
    fun turningItOffTakesTheNextRunAway() {
        pauseBackup()
        turnOff()
        BackupSchedule.endPauses(context)
        assertEquals(emptyList<WorkInfo>(), open(BackupSchedule.RUN))
        // As if somebody had turned it off while the run ended.
        BackupSchedule.runAfterPause(context, BackupSchedule.RUN)
        assertEquals(emptyList<WorkInfo>(), open(BackupSchedule.RUN))
    }

    @Test
    fun aLogoutTakesTheNextRunAway() {
        pauseBackup()
        isAway = false
        account = null
        status = 401
        // As the app does after a login and a logout.
        BackupSchedule.run(context, ExistingWorkPolicy.REPLACE)
        waitFor("signed out") { problem == Conditions.SIGNED_OUT && open(BackupSchedule.RUN).isEmpty() }
    }

    /** The app has forgotten the login, and the server is not there to say so. */
    private fun signOutWithoutServer() {
        pauseBackup()
        logout()
        asked.clear()
        BackupSchedule.run(context, ExistingWorkPolicy.REPLACE)
        waitFor("signed out") { problem == Conditions.SIGNED_OUT && open(BackupSchedule.RUN).isEmpty() }
        assertEquals(emptyList<String>(), asked)
        isAway = false
    }

    @Test
    fun asksNobodyAfterALogoutUntilTheSameAccountIsBack() {
        signOutWithoutServer()
        login("me")
        BackupSchedule.run(context, ExistingWorkPolicy.REPLACE)
        // It goes on with the photos.
        waitFor("run") { "/v1/features" in asked }
        assertTrue("$problem", problem != Conditions.SIGNED_OUT)
    }

    @Test
    fun sendsNothingToTheNextAccount() {
        signOutWithoutServer()
        login("other")
        BackupSchedule.run(context, ExistingWorkPolicy.REPLACE)
        waitFor("end") { problem == Conditions.OTHER_ACCOUNT && open(BackupSchedule.RUN).isEmpty() }
        assertEquals(setOf("/health", "/auth/me"), asked.toSet())
    }

    /** As while Android updates its WebView. That is no logout. */
    @Test
    fun triesAgainIfTheLoginCannotBeRead() {
        isAway = false
        WebCookies.open = { throw AndroidRuntimeException("There is no WebView.") }
        BackupSchedule.run(context)
        waitFor("pause") { open(BackupSchedule.RUN).singleOrNull()?.let { it.state == WorkInfo.State.ENQUEUED && it.runAttemptCount == 1 } == true }
        assertEquals(emptyList<String>(), asked)
        assertEquals(null, problem)
        WebCookies.open = CookieManager::getInstance
        BackupSchedule.endPauses(context)
        waitFor("run") { "/auth/me" in asked }
    }

    /** It would not know which photos the user has removed from Arciva. */
    @Test
    fun sendsNothingAsLongAsTheLibraryCannotBeRead() {
        isAway = false
        fun run() = BackupWork(context, mobile = false, { false }, {}).run()
        val rows = LibraryDatabase.of(context).writableDatabase
        rows.execSQL("ALTER TABLE places RENAME TO places_elsewhere")
        try {
            assertEquals(BackupWork.End.LATER, run())
            assertEquals(Conditions.NO_LIBRARY, problem)
            // Not even a question about a photo.
            assertEquals(setOf("/health", "/auth/me"), asked.toSet())
            // What is only shown goes on.
            BackupFiles(context, BackupSettings(context)).photos("me")
        } finally {
            rows.execSQL("ALTER TABLE places_elsewhere RENAME TO places")
        }
        assertEquals(BackupWork.End.DONE, run())
        assertEquals(null, problem)
        assertTrue("$asked", "/v1/features" in asked)
    }

    @Test
    fun onlyOneRunWaits() {
        isAway = false
        status = 503
        BackupSchedule.run(context)
        waiting(BackupSchedule.RUN)
        // Android has stopped the run after it had planned the next one, and the run comes there again.
        repeat(3) { BackupSchedule.runAfterPause(context, BackupSchedule.RUN) }
        assertEquals(
            listOf(WorkInfo.State.BLOCKED, WorkInfo.State.ENQUEUED),
            open(BackupSchedule.RUN).map { it.state }.sortedBy { it.name },
        )
        // Opening the app several times leaves one run in place of all of them.
        repeat(3) { BackupSchedule.isOpened(context) }
        waitFor("one run") { open(BackupSchedule.RUN).singleOrNull()?.runAttemptCount == 1 }
        BackupSchedule.endPauses(context)
        assertEquals(1, open(BackupSchedule.RUN).size)
    }

    /** What comes in the place of a run that was stopped does not wait behind it. */
    @Test
    fun aStoppedRunLeavesNothingBehind() {
        delayMs = 3_000
        begin(BackupSchedule.RUN, OneTimeWorkRequestBuilder<BackupWorker>())
        waitFor("first run") { asked.isNotEmpty() }
        BackupSchedule.run(context, ExistingWorkPolicy.REPLACE)
        delayMs = 0
        waitFor("one run") { open(BackupSchedule.RUN).singleOrNull()?.let { it.state == WorkInfo.State.ENQUEUED && it.runAttemptCount == 1 } == true }
        Thread.sleep(3_000)
        assertEquals(1, open(BackupSchedule.RUN).size)
    }

    /** The server has shown its key, or the app is new. Now the backup may use another network. */
    private fun giveOtherNetwork() {
        Server.save(context, origin, "a key")
        BackupSchedule.giveNetwork(context)
    }

    /** It is still the same work and only one: it tries once at once, and its pauses begin anew. */
    @Test
    fun anotherNetworkEndsThePauseOnce() {
        val paused = pauseBackup()
        assertEquals(0, paused.runAttemptCount)
        val before = work.getWorkInfosForUniqueWork(BackupSchedule.RUN).get().size
        asked.clear()
        giveOtherNetwork()
        waitFor("one try") { open(BackupSchedule.RUN).singleOrNull()?.let { it.state == WorkInfo.State.ENQUEUED && it.runAttemptCount == 1 } == true }
        val (info, minutes) = waiting(BackupSchedule.RUN)
        assertEquals(paused.id, info.id)
        assertTrue("$minutes", minutes <= 0.51)
        assertEquals(before, work.getWorkInfosForUniqueWork(BackupSchedule.RUN).get().size)
        // It has its network now, so nothing begins a second time.
        BackupSchedule.giveNetwork(context)
        assertEquals(info.generation, open(BackupSchedule.RUN).single().generation)
    }

    /** The next run was planned already, and the one before it has not ended yet. */
    @Test
    fun anotherNetworkKeepsTheRunBehindAnother() {
        assertTrue(BackupWork.turn.takeFirst { false })
        val next = try {
            begin(BackupSchedule.RUN, OneTimeWorkRequestBuilder<BackupWorker>())
            waitFor("running") { open(BackupSchedule.RUN).singleOrNull()?.state == WorkInfo.State.RUNNING }
            BackupSchedule.runAfterPause(context, BackupSchedule.RUN)
            val next = open(BackupSchedule.RUN).single { it.state == WorkInfo.State.BLOCKED }
            giveOtherNetwork()
            val infos = open(BackupSchedule.RUN)
            assertEquals(setOf(WorkInfo.State.RUNNING, WorkInfo.State.BLOCKED), infos.map { it.state }.toSet())
            assertEquals(next.generation + 1, infos.single { it.id == next.id }.generation)
            next
        } finally {
            BackupWork.turn.leave()
        }
        // The first one ends without planning another, and the second one tries once.
        waitFor("one try") { open(BackupSchedule.RUN).singleOrNull()?.let { it.state == WorkInfo.State.ENQUEUED && it.runAttemptCount == 1 } == true }
        assertEquals(next.id, open(BackupSchedule.RUN).single().id)
        assertEquals(2, work.getWorkInfosForUniqueWork(BackupSchedule.RUN).get().size)
    }

    private companion object {
        val NAMES = listOf(BackupSchedule.RUN, BackupSchedule.MOBILE, CardWorker.RUN)
    }
}
