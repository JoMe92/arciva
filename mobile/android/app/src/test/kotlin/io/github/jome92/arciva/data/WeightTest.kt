package io.github.jome92.arciva.data

import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WeightTest {
    /** The test of the server fails if one of its addresses with files is missing there. */
    private val addresses = JSONObject(File("../../../backend/tests/fixtures/file_addresses.json").readText())

    @Test
    fun `knows what each address of the server with files costs`() {
        for ((name, weight) in listOf("large" to Weight.LARGE, "part" to Weight.PART, "small" to Weight.SMALL)) {
            val list = addresses.getJSONArray(name)
            assertTrue(list.length() > 0)
            for (at in 0 until list.length()) {
                val (method, path) = list.getString(at).split(" ")
                val asked = path.replace(Regex("\\{[^}]+}"), "0f1e2d3c-0000-4000-8000-000000000000")
                assertEquals("$method $path", weight, Weight.of(method, asked))
            }
        }
    }

    @Test
    fun `what is only said about a file is small`() {
        for (path in listOf("begin", "check", "complete")) assertEquals(Weight.SMALL, Weight.of("POST", "/v1/uploads/$path"))
        assertEquals(Weight.SMALL, Weight.of("GET", "/v1/uploads/a"))
        assertEquals(Weight.SMALL, Weight.of("DELETE", "/v1/sounds/a"))
    }
}
