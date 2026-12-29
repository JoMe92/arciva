package io.github.jome92.arciva

import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.backup.BackupWork
import io.github.jome92.arciva.backup.BackupWorker
import io.github.jome92.arciva.backup.KeepRunning
import io.github.jome92.arciva.backup.UncheckedWifi
import io.github.jome92.arciva.backup.WorkNetwork
import io.github.jome92.arciva.card.CardWorker
import io.github.jome92.arciva.data.PhoneData
import java.util.UUID
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** In which networks Android lets the backup begin. */
@RunWith(AndroidJUnit4::class)
class WorkNetworkTest {
    private val context: Context = InstrumentationRegistry.getInstrumentation().targetContext
    private val jobs = context.getSystemService(JobScheduler::class.java)
    private val work = WorkManager.getInstance(context)

    @Before
    @After
    fun tidy() {
        for (name in listOf(BackupSchedule.RUN, CardWorker.RUN, SAMPLE)) work.cancelUniqueWork(name).result.get()
        jobs.cancel(JOB)
        Server.save(context, null)
        // Imports of other tests would wait for a server that does not exist. So a run has nothing to do.
        context.getSharedPreferences("backup", Context.MODE_PRIVATE).edit().clear().commit()
    }

    private fun begins(network: WorkNetwork) = KeepRunning.during(context, JOB, network) { true }

    /** Whether the network costs money for the rules of mobile data. Android must see it the same way. */
    private fun costs(): Boolean {
        val network = PhoneData.of(context).status().network
        assertTrue("There is a network", network.connected)
        assertEquals(context.getSystemService(ConnectivityManager::class.java).isActiveNetworkMetered, network.metered)
        return network.metered
    }

    private fun capabilities(request: NetworkRequest) = (0..63).filter(request::hasCapability).toSet()

    private fun job() = JobInfo.Builder(JOB, ComponentName(context, KeepRunning::class.java))

    @Test
    fun onlyTheCheckIsMissing() {
        val usual = job().setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED).build().requiredNetwork!!
        val expected = capabilities(usual) - NetworkCapabilities.NET_CAPABILITY_VALIDATED
        assertTrue(NetworkCapabilities.NET_CAPABILITY_VALIDATED in capabilities(usual))
        assertTrue(NetworkCapabilities.NET_CAPABILITY_INTERNET in expected)
        assertTrue(NetworkCapabilities.NET_CAPABILITY_NOT_METERED in expected)
        // Otherwise nobody could reach the server at home from elsewhere, for example with Tailscale.
        assertTrue(NetworkCapabilities.NET_CAPABILITY_NOT_VPN !in expected)
        val free = WorkNetwork.FREE.addTo(job()).build().requiredNetwork!!
        assertEquals(expected, capabilities(free))
        assertEquals((0..10).filter(usual::hasTransport), (0..10).filter(free::hasTransport))

        // WorkManager keeps the condition in a database, and makes the job from that.
        val sample = OneTimeWorkRequestBuilder<BackupWorker>().setConstraints(WorkNetwork.FREE.constraints())
            .setInitialDelay(1, TimeUnit.HOURS).build()
        work.enqueueUniqueWork(SAMPLE, ExistingWorkPolicy.REPLACE, sample).result.get()
        val planned = { jobs.forNamespace(WORK_MANAGER).allPendingJobs.find { it.extras.getString("EXTRA_WORK_SPEC_ID") == sample.stringId } }
        val end = System.currentTimeMillis() + 10_000
        while (planned() == null && System.currentTimeMillis() < end) Thread.sleep(100)
        assertEquals(expected, capabilities(planned()!!.requiredNetwork!!))
    }

    @Test
    fun beginsInAWifiThatAndroidHasNotChecked() = TestWifi.unchecked {
        assertNull(begins(WorkNetwork.FREE_CHECKED))
        assertEquals(true, begins(WorkNetwork.FREE))
        assertTrue(UncheckedWifi.isUnchecked(context))
        assertEquals(false, costs())
        // It costs money there, so the photos wait as before.
        TestWifi.metered {
            assertEquals(true, costs())
            assertNull(begins(WorkNetwork.FREE))
            assertNull(UncheckedWifi.reason(context))
        }
        assertEquals(true, begins(WorkNetwork.FREE))
    }

    @Test
    fun beginsBehindAVpn() {
        val tests = InstrumentationRegistry.getInstrumentation().context.packageName
        fun isVpn(network: NetworkCapabilities) = network.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
        TestWifi.shell("appops set $tests ACTIVATE_VPN allow")
        try {
            // An app may only start something of another one while somebody sees it.
            val began = TestWifi.shell("am start -W -n $tests/io.github.jome92.arciva.TestVpnSwitch")
            try {
                TestWifi.waitUntil("a VPN", seconds = 20, isSo = ::isVpn)
            } catch (error: AssertionError) {
                // It runs in a process of its own, so its errors are only there.
                val log = TestWifi.shell("logcat -d -s AndroidRuntime:E Vpn:V VpnService:V TestVpn:V ActivityTaskManager:I ActivityManager:W")
                throw AssertionError("$began\n${log.takeLast(4_000)}", error)
            }
            assertEquals(true, begins(WorkNetwork.FREE_CHECKED))
            assertEquals(true, begins(WorkNetwork.FREE))
            // The network below it decides.
            assertEquals(false, costs())
            // What every new request asks for would never begin.
            val direct = NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .addCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED).build()
            jobs.schedule(job().setRequiredNetwork(direct).build())
            Thread.sleep(5_000)
            assertNotNull(jobs.getPendingJob(JOB))
        } finally {
            TestWifi.shell("am start -W -n $tests/io.github.jome92.arciva.TestVpnSwitch --ez off true")
            TestWifi.waitUntil("without a VPN") { !isVpn(it) }
            TestWifi.shell("appops set $tests ACTIVATE_VPN default")
        }
    }

    /** As versions before have planned it. */
    private fun planAsBefore(name: String, request: OneTimeWorkRequest.Builder): UUID {
        val old = Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED).build()
        val planned = request.setConstraints(old).build()
        work.enqueueUniqueWork(name, ExistingWorkPolicy.REPLACE, planned).result.get()
        return planned.id
    }

    private fun infoOf(id: UUID) = work.getWorkInfoById(id).get()!!

    private fun waitForState(id: UUID, state: WorkInfo.State) {
        val end = System.currentTimeMillis() + 30_000
        while (infoOf(id).state != state && System.currentTimeMillis() < end) Thread.sleep(100)
        assertEquals("${infoOf(id)}", state, infoOf(id).state)
    }

    @Test
    fun whatWaitsGetsTheNewNetworkOnce() {
        Server.save(context, "https://arciva.example")
        TestWifi.unchecked {
            val waiting = listOf(
                planAsBefore(BackupSchedule.RUN, OneTimeWorkRequestBuilder<BackupWorker>()),
                planAsBefore(CardWorker.RUN, OneTimeWorkRequestBuilder<CardWorker>()),
            )
            Thread.sleep(5_000)
            assertEquals(List(2) { WorkInfo.State.ENQUEUED }, waiting.map { infoOf(it).state })
            val before = waiting.map { infoOf(it).generation }
            repeat(2) { BackupSchedule.giveNetwork(context) }
            // The same work begins now. Nothing took its place.
            waiting.forEach { waitForState(it, WorkInfo.State.SUCCEEDED) }
            BackupSchedule.giveNetwork(context)
            assertEquals(before.map { it + 1 }, waiting.map { infoOf(it).generation })
            // After a card, another run of the backup follows it, as always.
            val all = work.getWorkInfosForUniqueWork(BackupSchedule.RUN).get()
            assertTrue("$all", all.any { it.id == waiting[0] })
            assertEquals(List(2) { 1 }, waiting.map { infoOf(it).runAttemptCount })
        }
    }

    @Test
    fun whatRunsGoesOn() {
        Server.save(context, "https://arciva.example")
        TestWifi.waitUntil("checked") { it.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) }
        // So the backup waits for its turn, and runs meanwhile.
        assertTrue(BackupWork.turn.takeFirst { false })
        val id = try {
            planAsBefore(BackupSchedule.RUN, OneTimeWorkRequestBuilder<BackupWorker>()).also {
                waitForState(it, WorkInfo.State.RUNNING)
                BackupSchedule.giveNetwork(context)
                assertEquals(WorkInfo.State.RUNNING to 1, infoOf(it).run { state to runAttemptCount })
            }
        } finally {
            BackupWork.turn.leave()
        }
        waitForState(id, WorkInfo.State.SUCCEEDED)
        assertEquals(1, infoOf(id).runAttemptCount)
    }

    /** Whoever cannot recognise the server waits for the check, until the server has shown its key. */
    @Test
    fun anUnknownServerWaitsForTheCheck() = TestWifi.unchecked {
        Server.save(context, "http://192.0.2.1")
        assertEquals(WorkNetwork.FREE_CHECKED, WorkNetwork.forAll(context))
        assertEquals(UncheckedWifi.UNKNOWN_SERVER, UncheckedWifi.reason(context))
        val id = planAsBefore(BackupSchedule.RUN, OneTimeWorkRequestBuilder<BackupWorker>())
        BackupSchedule.giveNetwork(context)
        Thread.sleep(3_000)
        assertEquals(WorkInfo.State.ENQUEUED, infoOf(id).state)

        Server.save(context, "http://192.0.2.1", "a key")
        assertNull(UncheckedWifi.reason(context))
        BackupSchedule.followNetwork(context)
        waitForState(id, WorkInfo.State.SUCCEEDED)
    }

    private companion object {
        const val JOB = -8
        const val SAMPLE = "network-test"
        const val WORK_MANAGER = "androidx.work.systemjobscheduler"
    }
}
