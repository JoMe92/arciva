package io.github.jome92.arciva

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.AssumptionViolatedException
import org.junit.rules.TestRule
import org.junit.runner.Description
import org.junit.runners.model.Statement

/** With the rights of `adb`. */
internal fun shell(command: String): String =
    ParcelFileDescriptor.AutoCloseInputStream(InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(command))
        .reader().use { it.readText() }

/**
 * Before each test, waits for a network that costs nothing and that Android has checked. Until
 * then, Android begins no backup, and a card waits for Wi-Fi. A new emulator has its Wi-Fi some
 * time before that check, and tests that began meanwhile failed for a reason of their own.
 *
 * Without such a network, the test fails and says so. After a test that failed, the state of the
 * network and the log are next to the results.
 */
class CheckedNetwork(private val firstMs: Long = 180_000, private val needed: Map<Int, String> = NEEDED) : TestRule {
    private val context: Context get() = InstrumentationRegistry.getInstrumentation().targetContext
    private val networks get() = context.getSystemService(ConnectivityManager::class.java)

    override fun apply(test: Statement, description: Description) = object : Statement() {
        override fun evaluate() = try {
            waitForNetwork()
            test.evaluate()
        } catch (notForThisDevice: AssumptionViolatedException) {
            throw notForThisDevice
        } catch (error: Throwable) {
            save(description)
            throw error
        }
    }

    private fun waitForNetwork() {
        val begin = SystemClock.elapsedRealtime()
        var asked = begin
        while (!isThere()) {
            val now = SystemClock.elapsedRealtime()
            if (now - begin >= if (isMissing) minOf(LATER_MS, firstMs) else firstMs) {
                // Not for the test of this rule itself.
                isMissing = needed === NEEDED
                throw AssertionError("The device has no network that is free and checked by Android, so this test has not begun: ${state()}")
            }
            // Android waits longer after each check that failed, up to 10 minutes. This asks it to check now.
            if (now - asked >= ASK_MS) {
                asked = now
                networks.activeNetwork?.let { networks.reportNetworkConnectivity(it, true) }
            }
            Thread.sleep(250)
        }
        isMissing = false
    }

    private fun capabilities() = networks.activeNetwork?.let(networks::getNetworkCapabilities)

    private fun isThere() = capabilities()?.let { found -> needed.keys.all(found::hasCapability) } == true

    private fun state(): String {
        val found = capabilities() ?: return "there is no network"
        return needed.entries.joinToString { (capability, name) -> "$name: ${found.hasCapability(capability)}" }
    }

    /** Only where Gradle collects files, which is for the results of this run. */
    private fun save(description: Description) {
        val folder = InstrumentationRegistry.getArguments().getString("additionalTestOutputDir") ?: return
        // Whatever goes wrong here must not hide why the test has failed.
        runCatching {
            File(folder, "${description.methodName}.txt").printWriter().use { file ->
                file.println("Network: ${state()}")
                for (command in COMMANDS) {
                    file.println("\n== $command")
                    file.println(runCatching { shell(command) }.getOrElse(Throwable::toString))
                }
            }
        }
    }

    private companion object {
        val NEEDED = mapOf(
            NetworkCapabilities.NET_CAPABILITY_INTERNET to "internet",
            NetworkCapabilities.NET_CAPABILITY_VALIDATED to "checked",
            NetworkCapabilities.NET_CAPABILITY_NOT_METERED to "free",
        )
        val COMMANDS = listOf("dumpsys connectivity", "dumpsys jobscheduler io.github.jome92.arciva", "logcat -d -v threadtime -t 5000")

        const val ASK_MS = 15_000L

        /** After a test that got none, so that a run without a network ends before its time is up. */
        const val LATER_MS = 10_000L
        var isMissing = false
    }
}
