package io.github.jome92.arciva

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MovedSettingsTest {
    private val settings = JSONObject().put("arciva-theme-mode", "dark").put("arciva-language", JSONObject.NULL)

    @Test
    fun keepsWhatThePageHasGivenUnderANameOfItsOwn() {
        val packed = MovedSettings.pack(settings)!!
        val values = JSONObject(packed).getJSONObject("values")
        assertEquals("dark", values.getString("arciva-theme-mode"))
        assertTrue(values.has("arciva-language") && values.isNull("arciva-language"))
        // Each change of the address counts, also with the same settings.
        assertNotEquals(packed, MovedSettings.pack(settings))
    }

    @Test
    fun takesNothingElse() {
        assertNull(MovedSettings.pack(null))
        assertNull(MovedSettings.pack(JSONObject().put("a", JSONObject().put("b", 1))))
        assertNull(MovedSettings.pack(JSONObject().put("a", "x".repeat(1_100_000))))
        assertNull(MovedSettings.script("not JSON"))
    }

    /** A name of an export preset, for example, is only text for the page. */
    @Test
    fun aSettingIsNoProgram() {
        val nasty = "'); alert(1) </script> \" \\ \u2028 `\${1}`"
        val script = MovedSettings.script(MovedSettings.pack(JSONObject().put("name", nasty))!!)!!
        assertFalse("\u2028" in script)
        val text = Regex("""JSON\.parse\((".*")\)""").find(script)!!.groupValues[1]
        val read = JSONObject(org.json.JSONTokener(text).nextValue() as String)
        assertEquals(nasty, read.getJSONObject("values").getString("name"))
    }
}
