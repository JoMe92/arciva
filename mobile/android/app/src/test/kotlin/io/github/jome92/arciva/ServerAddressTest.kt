package io.github.jome92.arciva

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerAddressTest {
    private fun assertTries(input: String, vararg origins: String) =
        assertEquals(input, origins.toList(), ServerAddress.candidates(input))

    @Test
    fun serversInTheInternetNeedHttps() {
        assertTries("photos.example.com", "https://photos.example.com")
        assertTries("172.32.0.1", "https://172.32.0.1")
        assertTries("http://photos.example.com", "http://photos.example.com")
    }

    @Test
    fun serversAtHomeMayHaveNoHttps() {
        assertTries("192.168.1.5:8000", "https://192.168.1.5:8000", "http://192.168.1.5:8000")
        assertTries("raspberrypi:8000", "https://raspberrypi:8000", "http://raspberrypi:8000")
        assertTries("pi.local", "https://pi.local", "http://pi.local")
        assertTries("[fd00::1]:8000", "https://[fd00::1]:8000", "http://[fd00::1]:8000")
    }

    @Test
    fun addressesAreWrittenAsTheBrowserDoes() {
        assertTries(" HTTPS://Photos.Example.com:443/library?x=1 ", "https://photos.example.com")
        assertTries("http://pi:80", "http://pi")
    }

    @Test
    fun otherTextIsNoAddress() {
        for (input in listOf("", " ", "ftp://pi", "my server", "https://", "https://me:secret@pi", "file:///etc")) {
            assertTries(input)
        }
    }

    @Test
    fun onlyTheApiComesFromTheServer() {
        for (path in listOf("/v1/projects", "/auth/me", "/health")) assertTrue(ServerRequests.isForServer(path))
        for (path in listOf("/", "/library", "/assets/index.js", "/v10", "")) {
            assertFalse(ServerRequests.isForServer(path))
        }
    }

    @Test
    fun `without a server, only files of the app are answered`() {
        fun staysHere(url: String): Boolean {
            val (scheme, rest) = url.split(':', limit = 2)
            return ServerAddress.staysHere(scheme, ServerAddress.origin(url), "/" + rest.removePrefix("//").substringAfter('/', ""))
        }
        for (own in listOf("https://arciva.invalid/", "https://arciva.invalid/assets/index.js", "blob:https://arciva.invalid/1", "data:image/png,x")) {
            assertTrue(own, staysHere(own))
        }
        val others = listOf(
            "https://tiles.example.com/1/2/3.png", "http://192.168.1.4:8000/v1/projects", "http://arciva.invalid/", "https://arciva.invalid:8443/",
            // Nothing that could be shown, and an address that only the browser understands.
            "https://arciva.invalid/v1/projects", "https://me@arciva.invalid/", "https://a_b.example.com/", "wss://example.com/", "HTTPS://example.com/",
        )
        for (other in others) assertFalse(other, staysHere(other))
    }

    @Test
    fun `the page of a server that was left still gets files of the app, but nothing else`() {
        val old = "https://photos.example.com"
        assertTrue(ServerAddress.staysHere("https", old, "/assets/Library.js", old))
        assertFalse(ServerAddress.staysHere("https", old, "/v1/projects", old))
        assertFalse(ServerAddress.staysHere("https", "https://tiles.example.com", "/1.png", old))
        assertFalse(ServerAddress.staysHere("https", old, "/assets/Library.js"))
        // An odd address of a page that has none either.
        assertFalse(ServerAddress.staysHere("https", null, "/", null))
    }
}
