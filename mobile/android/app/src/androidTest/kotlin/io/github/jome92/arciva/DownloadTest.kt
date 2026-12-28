package io.github.jome92.arciva

import android.Manifest
import android.app.DownloadManager
import android.app.NotificationManager
import android.content.ContentUris
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.AndroidRuntimeException
import android.webkit.CookieManager
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.edit
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.ExistingWorkPolicy
import io.github.jome92.arciva.download.Download
import io.github.jome92.arciva.download.Downloads
import io.github.jome92.arciva.offline.Offline
import java.security.KeyPair
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okio.Buffer
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Files of a server without HTTPS, which the app loads itself, and what older versions left behind. */
@RunWith(AndroidJUnit4::class)
class DownloadTest {
    /** The downloads wait for Wi-Fi, too. */
    @get:Rule
    val network = CheckedNetwork()

    private val context: Context = InstrumentationRegistry.getInstrumentation().targetContext
    private val server = MockWebServer()
    private val seen = CopyOnWriteArrayList<RecordedRequest>()
    private val content = ByteArray(3_000_000) { (it * 7 + it / 253).toByte() }
    private val origin get() = "http://127.0.0.1:${server.port}"
    private val name = "download-test-${System.currentTimeMillis()}.zip"

    /** Whose cookie it is. The files belong to "me". */
    @Volatile
    private var account = "me"

    @Volatile
    private var isSlow = false

    @Volatile
    private var isHealthy = true

    /** Without one, the server cannot show who it is. */
    @Volatile
    private var key: KeyPair? = null

    /** Without it, a part cannot go on. */
    @Volatile
    private var hasTag = true

    @Before
    fun start() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                seen += request
                val json = MockResponse().setHeader("Content-Type", "application/json")
                return when (request.path?.substringBefore('?')) {
                    "/health" -> json.setBody(if (isHealthy) TestIdentity.health(key, request.requestUrl?.queryParameter("nonce")) else """{"ok": false}""")
                    "/auth/me" -> json.setBody("""{"id": "$account"}""")
                    "/v1/file.zip" -> if (account != "me") json.setResponseCode(404).setBody("{}") else file(request)
                    else -> json.setResponseCode(404).setBody("{}")
                }
            }
        }
        server.start()
        tidy()
        Server.save(context, origin)
        login("me")
        WebCookies(context, origin).write("arciva_session=secret; Path=/; Max-Age=600; HttpOnly")
    }

    private fun file(request: RecordedRequest): MockResponse {
        val from = request.getHeader("Range")?.takeIf { request.getHeader("If-Range") == TAG }?.removePrefix("bytes=")?.removeSuffix("-")?.toInt()
        val answer = MockResponse().apply { if (hasTag) setHeader("ETag", TAG) }.setBody(Buffer().write(content, from ?: 0, content.size - (from ?: 0)))
        if (from != null) answer.setResponseCode(206).setHeader("Content-Range", "bytes $from-${content.size - 1}/${content.size}")
        return if (isSlow) answer.throttleBody(100_000, 1, TimeUnit.SECONDS) else answer
    }

    private fun login(who: String?) = context.getSharedPreferences("offline", Context.MODE_PRIVATE).edit(commit = true) { putString("account", who) }

    /** As if the app had ended in the middle of a logout. */
    private fun leaving(isSo: Boolean) = context.getSharedPreferences("offline", Context.MODE_PRIVATE).edit(commit = true) { putBoolean("leaving", isSo) }

    private fun tidy() {
        leaving(false)
        Server.save(context, null)
        Downloads.endOthers(context, null)
        login(null)
        CookieManager.getInstance().removeAllCookies(null)
    }

    @After
    fun stop() {
        tidy()
        files().forEach { context.contentResolver.delete(it, null, null) }
        server.shutdown()
    }

    /** What other apps see of it. */
    private fun files(): List<Uri> {
        val folder = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        return context.contentResolver.query(folder, arrayOf("_id"), "_display_name = ? AND is_pending = 0", arrayOf(name), null)!!.use { rows ->
            generateSequence { if (rows.moveToNext()) ContentUris.withAppendedId(folder, rows.getLong(0)) else null }.toList()
        }
    }

    private fun asked() = seen.filter { it.path!!.startsWith("/v1/file.zip") }

    private fun waitFor(what: String, isSo: () -> Boolean) {
        val end = System.currentTimeMillis() + 60_000
        while (!isSo() && System.currentTimeMillis() < end) Thread.sleep(100)
        assertTrue("$what: ${seen.map { it.path to it.getHeader("Range") }}, ${files()}", isSo())
    }

    private fun assertIsThere() {
        val bytes = context.contentResolver.openInputStream(files().single())!!.use { it.readBytes() }
        assertArrayEquals(content, bytes)
    }

    @Test
    fun loadsAFileAfterItHasCheckedTheServer() {
        Downloads.start(context, "$origin/v1/file.zip?a=1", name, "application/zip", anyNetwork = false)
        waitFor("complete") { files().isNotEmpty() }
        assertIsThere()
        assertEquals("/v1/file.zip?a=1", asked().single().path)
        assertEquals("arciva_session=secret", asked().single().getHeader("Cookie"))
        assertTrue(seen.first().path!!.startsWith("/health"))
        assertTrue(seen.filter { it.path!!.startsWith("/health") }.all { it.getHeader("Cookie") == null })
    }

    /** The app has ended just after the file became visible, and before it was forgotten. */
    @Test
    fun writesNothingIntoAFileThatOthersSee() {
        hasTag = false
        Downloads.start(context, "$origin/v1/file.zip", name, "application/zip", anyNetwork = false)
        waitFor("complete") { files().isNotEmpty() }
        waitFor("forgotten") { kept().getString("all", null) == "{}" }
        val before = Download("ended", 100, origin, "/v1/file.zip", name, null, "me", false, System.currentTimeMillis(), files().single().toString(), isComplete = true)
        kept().edit(commit = true) { putString("all", JSONObject().put("ended", before.toJson()).toString()) }
        Downloads.enqueue(context, "ended", false, ExistingWorkPolicy.KEEP)
        waitFor("forgotten again") { Downloads.find(context, "ended") == null }
        assertEquals(1, asked().size)
        assertIsThere()
    }

    private fun kept() = context.getSharedPreferences("downloads", Context.MODE_PRIVATE)

    /** Nobody sees half a file, and nothing of it goes on for somebody else. */
    @Test
    fun endsWithTheLogin() {
        isSlow = true
        Downloads.start(context, "$origin/v1/file.zip", name, "application/zip", anyNetwork = false)
        waitFor("begun") { asked().isNotEmpty() }
        Thread.sleep(2_000)
        assertEquals(emptyList<Uri>(), files())
        login("other")
        account = "other"
        Downloads.endOthers(context, "other")
        Thread.sleep(5_000)
        assertEquals(emptyList<Uri>(), files())
        assertEquals(1, asked().size)
    }

    /** The login is still there, as the server has not ended it. */
    @Test
    fun endsAtOnceAfterALogoutThatBrokeOff() {
        leaving(true)
        Downloads.start(context, "$origin/v1/file.zip", name, "application/zip", anyNetwork = false)
        waitFor("forgotten") { kept().getString("all", null) == "{}" }
        assertEquals("arciva_session=secret", CookieManager.getInstance().getCookie(origin))
        Thread.sleep(3_000)
        assertEquals(emptyList<String?>(), seen.map { it.path })
        assertEquals(emptyList<Uri>(), files())
    }

    @Test
    fun stopsInTheMiddleAfterALogoutThatBrokeOff() {
        isSlow = true
        Downloads.start(context, "$origin/v1/file.zip", name, "application/zip", anyNetwork = false)
        waitFor("begun") { asked().isNotEmpty() }
        val before = seen.size
        leaving(true)
        waitFor("forgotten") { kept().getString("all", null) == "{}" }
        assertEquals(before, seen.size)
        assertEquals(emptyList<Uri>(), files())
    }

    /** As at home without the internet. The server has shown before who it is. */
    @Test
    fun loadsInAWifiThatAndroidHasNotChecked() {
        val known = TestIdentity.newKey().also { key = it }
        Server.save(context, origin, TestIdentity.publicKey(known))
        TestWifi.unchecked {
            Downloads.start(context, "$origin/v1/file.zip", name, "application/zip", anyNetwork = false)
            waitFor("complete") { files().isNotEmpty() }
        }
        assertEquals(1, asked().size)
    }

    @Test
    fun waitsThereForAServerThatNobodyKnows() {
        TestWifi.unchecked {
            Downloads.start(context, "$origin/v1/file.zip", name, "application/zip", anyNetwork = false)
            Thread.sleep(5_000)
            assertEquals(emptyList<String?>(), seen.map { it.path })
        }
        waitFor("complete once Android has checked it") { files().isNotEmpty() }
    }

    @Test
    fun asksNothingOfAnotherServer() {
        isHealthy = false
        Server.forgetAnswers()
        Downloads.start(context, "$origin/v1/file.zip", name, "application/zip", anyNetwork = false)
        waitFor("asked who it is") { seen.isNotEmpty() }
        Thread.sleep(3_000)
        assertTrue(seen.all { it.path!!.startsWith("/health") && it.getHeader("Cookie") == null })
    }

    /** As an older version has given it to the system. */
    private fun giveToTheSystem(): Long = context.getSystemService(DownloadManager::class.java).enqueue(
        DownloadManager.Request(Uri.parse("$origin/v1/file.zip")).setTitle(name).addRequestHeader("Cookie", "arciva_session=secret")
            .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name),
    )

    private fun ofTheSystem(id: Long) = context.getSystemService(DownloadManager::class.java)
        .query(DownloadManager.Query().setFilterById(id)).use { it.count }

    @Test
    fun takesOverWhatTheSystemHasNotCompleted() {
        isSlow = true
        val id = giveToTheSystem()
        waitFor("begun") { asked().isNotEmpty() }
        isSlow = false
        repeat(2) { Downloads.takeOver(context) }
        assertEquals(0, ofTheSystem(id))
        waitFor("complete") { files().isNotEmpty() }
        assertIsThere()
        // The one of the system, and one of the app.
        assertEquals(2, asked().size)
        Downloads.takeOver(context)
        Thread.sleep(3_000)
        assertEquals(2, asked().size)
    }

    private fun allowNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            InstrumentationRegistry.getInstrumentation().uiAutomation.grantRuntimePermission(context.packageName, Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    @Test
    fun takesOverNothingForNobodyAndTriesOnceForAnother() {
        allowNotifications()
        isSlow = true
        val first = giveToTheSystem()
        waitFor("begun") { asked().isNotEmpty() }
        login(null)
        assertEquals(null, Offline.account(context))
        Downloads.takeOver(context)
        assertEquals(0, ofTheSystem(first))
        Thread.sleep(3_000)
        val said = context.getSystemService(NotificationManager::class.java).activeNotifications.single { it.tag == "system-$first" }
        assertEquals(context.getString(R.string.download_signed_out), said.notification.extras.getString("android.title"))
        NotificationManagerCompat.from(context).cancel(said.tag, said.id)
        assertEquals(1, asked().size)

        val second = giveToTheSystem()
        waitFor("begun again") { asked().size == 2 }
        login("other")
        account = "other"
        Downloads.takeOver(context)
        assertEquals(0, ofTheSystem(second))
        waitFor("refused") { asked().size == 3 }
        Thread.sleep(5_000)
        assertEquals(3, asked().size)
        assertEquals(emptyList<Uri>(), files())
    }

    @Test
    fun keepsOnlyTheCookiesOfArciva() {
        val cookies = CookieManager.getInstance()
        for (other in listOf("big=${"x".repeat(3_000)}; Path=/", "arciva_session=foreign; Path=/v1", "arciva_device=known; Path=/auth")) {
            cookies.setCookie(origin, "$other; Max-Age=600")
        }
        assertTrue(cookies.getCookie("$origin/v1/a").contains("big="))
        context.getSharedPreferences("server", Context.MODE_PRIVATE).edit(commit = true) { remove("cookies-cleaned") }
        OldCookies.cleanOnce(context)
        assertEquals("arciva_session=secret", cookies.getCookie("$origin/v1/a"))
        assertEquals(setOf("arciva_session=secret", "arciva_device=known"), cookies.getCookie("$origin/auth/me").split("; ").toSet())
        // Only once.
        cookies.setCookie(origin, "later=1; Path=/")
        OldCookies.cleanOnce(context)
        assertTrue(cookies.getCookie(origin).contains("later=1"))
    }

    /** Android has no WebView for a moment while it updates it. */
    @Test
    fun startsWithoutAWebView() {
        val settings = context.getSharedPreferences("server", Context.MODE_PRIVATE).apply { edit(commit = true) { remove("cookies-cleaned") } }
        OldCookies.cleanOnce(context) { throw AndroidRuntimeException("No WebView installed") }
        assertFalse(settings.getBoolean("cookies-cleaned", false))
        // The next start tries again.
        CookieManager.getInstance().setCookie(origin, "big=1; Path=/")
        OldCookies.cleanOnce(context)
        assertEquals("arciva_session=secret", CookieManager.getInstance().getCookie(origin))
        assertTrue(settings.getBoolean("cookies-cleaned", false))
    }

    private companion object {
        const val TAG = "\"one\""
    }
}
