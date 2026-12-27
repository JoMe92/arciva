package io.github.jome92.arciva.library

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Test

class LoginMarkTest {
    @Test
    fun `a login is the same however it was typed`() {
        assertEquals(LoginMark.of("secret", "somebody@example.com"), LoginMark.of("secret", " Somebody@Example.com "))
    }

    @Test
    fun `other logins and other phones have other marks`() {
        val mark = LoginMark.of("secret", "somebody@example.com")
        assertNotEquals(mark, LoginMark.of("secret", "other@example.com"))
        assertNotEquals(mark, LoginMark.of("another secret", "somebody@example.com"))
        assertFalse("somebody" in mark)
    }
}
