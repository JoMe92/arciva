package io.github.jome92.arciva

import android.net.NetworkCapabilities
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.AssumptionViolatedException
import org.junit.Test
import org.junit.runner.Description
import org.junit.runner.RunWith
import org.junit.runners.model.Statement

@RunWith(AndroidJUnit4::class)
class CheckedNetworkTest {
    /** It must not count as skipped, because nobody would notice that nothing was tested. */
    @Test
    fun withoutTheNetworkATestFailsAndDoesNotBegin() {
        var hasBegun = false
        val test = object : Statement() {
            override fun evaluate() {
                hasBegun = true
            }
        }
        // No emulator and no phone at home has this one.
        val never = mapOf(NetworkCapabilities.NET_CAPABILITY_IA to "never there")
        val name = "expectedToFail"
        val error = assertThrows(Throwable::class.java) {
            CheckedNetwork(firstMs = 1_000, needed = never).apply(test, Description.createTestDescription(javaClass, name)).evaluate()
        }
        assertFalse(error is AssumptionViolatedException)
        assertTrue(error.message, "never there: false" in error.message.orEmpty())
        assertFalse(hasBegun)
        InstrumentationRegistry.getArguments().getString("additionalTestOutputDir")?.let { folder ->
            val saved = File(folder, "$name.txt").readText()
            for (part in listOf("never there: false", "== dumpsys connectivity", "== logcat")) assertTrue(part, part in saved)
        }
    }
}
