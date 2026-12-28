package io.github.jome92.arciva

import org.junit.Assert.assertEquals
import org.junit.Test

class OldCookiesTest {
    @Test
    fun keepsOnlyThoseOfArciva() {
        // The names, paths and flags of `security.py`.
        val sent = mapOf("/" to "big=xxx; arciva_session=foreign; arciva_session=own:1.2; my_arciva_session=3", "/auth" to "arciva_session=own:1.2; arciva_device=d")
        assertEquals(
            listOf(
                "arciva_session=own:1.2; Path=/; Max-Age=1209600; HttpOnly; SameSite=Lax",
                "arciva_device=d; Path=/auth; Max-Age=31536000; HttpOnly; SameSite=Lax",
            ),
            OldCookies.own(sent::get),
        )
    }

    @Test
    fun setsNothingWithoutALogin() {
        assertEquals(emptyList<String>(), OldCookies.own { "a=1; b" })
        assertEquals(emptyList<String>(), OldCookies.own { null })
    }
}
