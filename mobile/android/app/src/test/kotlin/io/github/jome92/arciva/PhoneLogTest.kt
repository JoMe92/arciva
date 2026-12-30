package io.github.jome92.arciva

import java.io.IOException
import java.io.PrintWriter
import java.io.StringWriter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PhoneLogTest {
    private fun written(error: Throwable) =
        StringWriter().also { error.printStackTrace(PrintWriter(it)) }.toString()

    @Test
    fun namesTheKindAndThePlaceOfAnErrorOnly() {
        val error = IOException("Cannot read party.jpg", IllegalStateException("http://photos.example"))
        // Without this, the test would also pass if the messages were never written.
        assertTrue("party.jpg" in written(error) && "photos.example" in written(error))

        val log = written(error.forLog())
        assertFalse(log, "party.jpg" in log || "photos.example" in log)
        assertTrue(log, "java.io.IOException" in log && "java.lang.IllegalStateException" in log)
        assertEquals(error.stackTrace.toList(), error.forLog().stackTrace.toList())
    }
}
