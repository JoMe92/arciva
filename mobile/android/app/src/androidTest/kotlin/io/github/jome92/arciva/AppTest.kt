package io.github.jome92.arciva

import android.app.job.JobScheduler
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaScannerConnection
import android.net.TrafficStats
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.util.Log
import android.webkit.CookieManager
import androidx.core.content.FileProvider
import androidx.exifinterface.media.ExifInterface
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import androidx.work.ExistingWorkPolicy
import com.getcapacitor.CapConfig
import com.getcapacitor.Logger
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.backup.BackupQueue
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.BackupTransfer
import io.github.jome92.arciva.backup.BackupWork
import io.github.jome92.arciva.backup.FileOrigin
import io.github.jome92.arciva.backup.GalleryState
import io.github.jome92.arciva.backup.KeepRunning
import io.github.jome92.arciva.backup.LongWorker
import io.github.jome92.arciva.backup.PhoneMedia
import io.github.jome92.arciva.backup.Rule
import io.github.jome92.arciva.backup.SourceFile
import io.github.jome92.arciva.backup.WorkNetwork
import io.github.jome92.arciva.card.MediaKinds
import io.github.jome92.arciva.card.PhoneCopies
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.library.Library
import io.github.jome92.arciva.library.LibraryDatabase
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.offline.OfflineServer
import io.github.jome92.arciva.phone.PhonePictures
import io.github.jome92.arciva.share.SharedPhotos
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.CookieHandler
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ProxySelector
import java.net.SocketAddress
import java.net.URI
import java.net.URL
import java.security.KeyPair
import java.security.MessageDigest
import java.util.Base64
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule as TestRule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AppTest {
    @get:TestRule
    val network = CheckedNetwork()

    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context: Context = instrumentation.targetContext
    private val server = MockWebServer()

    @Volatile
    private var signedIn = false
        set(value) {
            field = value
            // As a real login. When it expires on the server, the phone still has it.
            if (value) WebCookies(context, origin).write("session=me; HttpOnly; Path=/; Max-Age=3600")
        }

    @Volatile
    private var reachable = true
    private val announced = CopyOnWriteArrayList<JSONObject>()
    private val paths = CopyOnWriteArrayList<String>()

    /** The cookies that came with the question who the server is. */
    private val askedWith = CopyOnWriteArrayList<String>()

    /** What the answers for the account and its projects set, as the server prolongs the login. */
    @Volatile
    private var prolonged: String? = null

    /** The next question who is logged in waits for this, and its answer brings a cookie. */
    private val late = AtomicReference<CountDownLatch?>()

    /** The bytes of each upload, by the ID that this server gave the photo. */
    private val arrived = ConcurrentHashMap<Int, ByteArray>()

    /** Which server answers. Without a key, it is one of an older version. */
    @Volatile
    private var key: KeyPair? = null

    private fun health(nonce: String?) = TestIdentity.health(key, nonce)

    private fun newKey() = TestIdentity.newKey()

    /** The cookies that came with each question to end the login. */
    private val loggedOut = CopyOnWriteArrayList<String>()

    /** Answers like Arciva, and repeats what it got. */
    private val arciva = object : Dispatcher() {
        override fun dispatch(request: RecordedRequest): MockResponse {
            val json = MockResponse().setHeader("Content-Type", "application/json")
            request.path?.let { paths += it }
            prolonged?.takeIf { request.path in setOf("/auth/me", "/v1/projects") }?.let { json.setHeader("Set-Cookie", "session=$it; HttpOnly; Path=/") }
            if (!reachable) return MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)
            if (request.path == "/auth/me") {
                late.getAndSet(null)?.let {
                    it.await(60, TimeUnit.SECONDS)
                    return json.setHeader("Set-Cookie", "session=late; HttpOnly; Path=/").setBody("""{"id": "me", "email": "me@example.com"}""")
                }
            }
            return when (request.path?.substringBefore('?')) {
                "/v1/projects" -> json.setBody(if (request.method == "GET") """[{"title": "Summer"}]""" else request.body.readUtf8())
                "/health" -> {
                    request.getHeader("Cookie")?.let { askedWith += it }
                    json.setHeader("Set-Cookie", "session=foreign; HttpOnly; Path=/").setBody(health(request.requestUrl?.queryParameter("nonce")))
                }
                // With an age, like the one of Arciva. Android forgets the others when the app ends.
                "/v1/login" -> json.setHeader("Set-Cookie", "session=secret; Max-Age=3600; HttpOnly; SameSite=Lax; Path=/")
                    .setBody("{}")
                "/auth/logout" -> {
                    loggedOut += request.getHeader("Cookie").orEmpty()
                    signedIn = false
                    json.setHeader("Set-Cookie", "session=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/").setResponseCode(204)
                }
                "/v1/echo" -> json.setBody("${request.getHeader("Cookie")}|${request.body.readUtf8()}")
                "/v1/uploads/check" -> {
                    val sums = JSONObject(request.body.readUtf8()).getJSONArray("checksums")
                    val files = (0 until sums.length()).map {
                        JSONObject().put("sha256", sums.getString(it)).put("state", "new")
                    }
                    json.setBody(JSONObject().put("files", JSONArray(files)).toString())
                }
                "/v1/uploads/init", "/v1/projects/7/uploads/init", "/v1/projects/8/uploads/init" -> {
                    announced += JSONObject(request.body.readUtf8())
                    json.setResponseCode(201).setBody("""{"asset_id": "${announced.size}", "upload_token": "t"}""")
                }
                "/v1/uploads/complete" -> json.setBody("""{"status": "QUEUED"}""")
                "/auth/me" -> if (signedIn) json.setBody("""{"id": "me", "email": "me@example.com"}""") else json.setResponseCode(401).setBody("""{"detail": "Not logged in"}""")
                "/auth/signup" -> json.setBody("""{"open": false, "needs_code": false}""")
                else -> upload(request)?.let(json::setBody) ?: json.setResponseCode(404).setBody("""{"detail": "From the server"}""")
            }
        }
    }

    /** Every photo gets a new ID, also one that is announced again after a break. */
    private fun upload(request: RecordedRequest): String? {
        val number = UPLOAD.matchEntire(request.path.orEmpty())?.groupValues?.get(1)?.toInt() ?: return null
        if (request.method == "PUT") arrived[number] = request.body.readByteArray()
        return JSONObject().put("received", arrived[number]?.size ?: 0).put("complete", arrived.containsKey(number)).toString()
    }

    @Before
    fun start() {
        server.dispatcher = arciva
        server.start()
        Server.save(context, null)
        context.getSharedPreferences("server", Context.MODE_PRIVATE).edit().remove("alone").commit()
        CookieManager.getInstance().removeAllCookies(null)
    }

    @After
    fun stop() {
        Server.save(context, null)
        server.shutdown()
    }

    private val origin get() = "http://127.0.0.1:${server.port}"

    private fun open() {
        context.startActivity(
            Intent(context, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
        )
    }

    /** The result of a script in the interface, as JSON. Null while there is no page. */
    private fun run(script: String): String? {
        val result = CompletableFuture<String?>()
        instrumentation.runOnMainSync {
            val shown = ActivityLifecycleMonitorRegistry.getInstance()
                .getActivitiesInStage(Stage.RESUMED).filterIsInstance<MainActivity>().firstOrNull()
            val view = shown?.bridge?.webView
            if (view == null) result.complete(null) else view.evaluateJavascript(script, result::complete)
        }
        return result.get(20, TimeUnit.SECONDS)
    }

    private fun waitFor(what: String, script: String, expected: String = "true") {
        val end = System.currentTimeMillis() + 60_000
        var last: String? = null
        while (System.currentTimeMillis() < end) {
            last = run(script)
            if (last == expected) return
            Thread.sleep(250)
        }
        throw AssertionError("$what: expected $expected, but got $last. Page: ${run("document.body.innerText")}")
    }

    /** Android gives keys to the window with the focus, which comes later than the page. */
    private fun waitForFocus() {
        val end = System.currentTimeMillis() + 60_000
        var focus = false
        while (!focus && System.currentTimeMillis() < end) {
            instrumentation.runOnMainSync {
                focus = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                    .any { it is MainActivity && it.hasWindowFocus() }
            }
            if (!focus) Thread.sleep(250)
        }
        if (!focus) {
            val windows = shell("dumpsys window displays").lines().filter { "mCurrentFocus" in it || "mFocusedApp" in it }
            throw AssertionError("The app has no focus, but: ${windows.joinToString(transform = String::trim)}")
        }
    }

    /** Waits for a promise, which evaluateJavascript cannot do. */
    private fun await(promise: String): String {
        run("window.answer = null; ($promise).then(x => window.answer = 'ok:' + x, e => window.answer = 'error:' + e.message)")
        waitFor(promise, "typeof window.answer === 'string'")
        return run("window.answer")!!.trim('"')
    }

    /**
     * Opens the app with the account "me". The page is there before the server has said who is
     * logged in. The interface waits for that before it shows anything of the backup or a card.
     */
    private fun openSignedIn() {
        signedIn = true
        Server.save(context, origin)
        open()
        waitFor("page of the server", "location.origin", "\"$origin\"")
        assertEquals("ok:me", await("fetch('/auth/me').then(r => r.json()).then(x => x.id)"))
        waitForThePagesOwnQuestions()
    }

    /**
     * The page asks who is logged in, too, and its answer can come later than the one above. The
     * app would then learn the account again, although a test has let it leave meanwhile.
     */
    private fun waitForThePagesOwnQuestions() {
        waitFor("page of the account", "!!document.querySelector('a[href=\"/library\"]')")
        // The page can have asked a second time, while the app still waits for the first answer.
        val isAsking = {
            Thread.getAllStackTraces().values.any { calls -> calls.any { it.className == OfflineServer::class.java.name } }
        }
        val end = System.currentTimeMillis() + 60_000
        // Between two questions, nobody asks for a moment. Only a longer silence is the end.
        var quiet = 0
        while (quiet < 5 && System.currentTimeMillis() < end) {
            quiet = if (isAsking()) 0 else quiet + 1
            Thread.sleep(100)
        }
        assertEquals("the app still waits for an answer", 5, quiet)
    }

    /**
     * Waits until the device shows a page: a page can be there and nobody sees it. The build
     * puts the picture next to the results.
     */
    private fun photograph(name: String) {
        val end = System.currentTimeMillis() + 30_000
        var picture: Bitmap
        var colors: Int
        do {
            Thread.sleep(1_000)
            picture = instrumentation.uiAutomation.takeScreenshot().copy(Bitmap.Config.ARGB_8888, false)
            // Without the bars of the system.
            val pixels = IntArray(picture.width * picture.height / 2)
            picture.getPixels(pixels, 0, picture.width, 0, picture.height / 4, picture.width, picture.height / 2)
            colors = pixels.distinct().size
        } while (colors < 20 && System.currentTimeMillis() < end)
        InstrumentationRegistry.getArguments().getString("additionalTestOutputDir")?.let { folder ->
            File(folder, "$name.png").outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
        assertTrue("$name shows only $colors colors", colors >= 20)
    }

    /** The storage of the page begins empty at each address. */
    @Test
    fun settingsMoveWithTheAddress() {
        fun saved(name: String) = run("localStorage.getItem('$name')")
        fun move(method: String, more: String) =
            run("Capacitor.nativePromise('ArcivaServer', '$method', {$more settings: {'arciva-theme-mode': localStorage.getItem('arciva-theme-mode'), 'workspace:left-width': localStorage.getItem('workspace:left-width')}}); 1")
        open()
        waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
        run("localStorage.setItem('arciva-theme-mode', 'dark'); localStorage.setItem('workspace:left-width', '321'); 1")

        move("connect", "address: '$origin',")
        waitFor("page of the server", "location.origin", "\"$origin\"")
        assertEquals("\"dark\"", saved("arciva-theme-mode"))
        assertEquals("\"321\"", saved("workspace:left-width"))

        // What the user changes afterwards stays, also after a new start.
        run("localStorage.setItem('arciva-theme-mode', 'light'); localStorage.removeItem('workspace:left-width'); window.old = true; 1")
        open()
        waitFor("new page", "location.origin === '$origin' && !window.old && document.readyState === 'complete'")
        assertEquals("\"light\"", saved("arciva-theme-mode"))
        assertEquals("null", saved("workspace:left-width"))

        // Back at an address with older settings, the newer ones count, also that there is none.
        move("disconnect", "")
        waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
        assertEquals("\"light\"", saved("arciva-theme-mode"))
        assertEquals("null", saved("workspace:left-width"))
    }

    /** A login that nobody has begun, or that does not work, changes nothing of the phone. */
    @Test
    fun theLoginLeadsBackToThePhoneWithoutAServer() {
        Server.startAlone(context)
        open()
        waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
        val fact = "ArcivaLibrary', 'run', {steps: [{sql"
        assertEquals("ok:1", await("Capacitor.nativePromise('$fact: \"INSERT OR REPLACE INTO facts VALUES ('', 'test', 'mine')\"}]}).then(r => r.results[0].changed)"))
        run("Capacitor.nativePromise('ArcivaServer', 'connect', {address: '$origin', settings: {}}); 1")
        waitFor("login", "location.origin === '$origin' && !!document.querySelector('input[type=password]')")
        assertFalse(Server.isAlone(context))
        val back = "[...document.querySelectorAll('button')].find(b => /this phone|diesem Handy/.test(b.textContent))"
        waitFor("way back", "!!$back")
        run("$back.click()")
        waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
        assertTrue(Server.isAlone(context))
        assertEquals("ok:mine", await("Capacitor.nativePromise('$fact: \"SELECT value FROM facts WHERE scope = '' AND name = 'test'\"}]}).then(r => r.results[0].rows[0].value)"))
        await("Capacitor.nativePromise('$fact: \"DELETE FROM facts WHERE scope = '' AND name = 'test'\"}]})")
    }

    /** A phone that was updated with a server and login already in place. */
    @Test
    fun switchesLibrariesWhileTheServerIsOff() {
        val identity = newKey()
        key = identity
        openSignedIn()
        val library = Library(context)
        val account = library.scope()!!
        val cookie = WebCookies(context, origin)
        val rules = BackupSettings(context)
        val mine = Rule("mine", emptySet(), "7", "Only in the account", mobileData = false, from = 5)
        val state = "Capacitor.nativePromise('ArcivaServer', 'state').then(s => [s.alone, s.parked, s.canSwitch].join())"
        fun switch(phone: Boolean) {
            val label = if (phone) "Phone|Handy" else "Cloud"
            val button = "[...document.querySelectorAll('button[aria-pressed=false]')].find(b => /^($label)$/.test(b.textContent))"
            waitFor("choice of $label", "!!$button")
            run("$button.click()")
            val page = if (phone) Server.NONE else origin
            waitFor("library at $page", "location.origin === '$page' && document.readyState === 'complete'")
        }
        try {
            assertEquals("ok:false,false,true", await(state))
            assertEquals(TestIdentity.publicKey(identity), Server.key(context))
            assertEquals("session=me", cookie.read())
            putShared(1, Offline.known(context))
            rules.connect("me", listOf(mine))
            reachable = false
            switch(true)
            assertEquals("ok:true,true,true", await(state))
            assertNull(Server.saved(context))
            assertNull(Offline.owner)
            assertNull(Offline.account(context))
            assertNull(cookie.read())
            assertNull(library.scopeOf("me"))
            assertEquals("", library.scope())
            assertEquals("ok:", sharedNow())
            assertFalse(rules.enabled)
            assertEquals(BackupWork.End.WAITS, BackupWork(context, false, { false }, {}).run())
            assertThrows(IOException::class.java) { Server.check(context, origin) }
            assertThrows(IOException::class.java) { Server.check(context, "https://example.invalid") }
            assertTrue(await("Capacitor.nativePromise('ArcivaServer', 'disconnect', {})").startsWith("error:"))
            assertTrue(await("Capacitor.nativePromise('ArcivaServer', 'connect', {address: '$origin'})").startsWith("error:"))

            val asked = paths.size
            putShared(2, Offline.known(context))
            openAgain()
            assertEquals("ok:true,true,true", await(state))
            assertEquals("ok:2.jpg", sharedNow())
            assertEquals("ok:504", await("fetch('/auth/me').then(r => r.status)"))
            assertEquals(asked, paths.size)
            await("Capacitor.nativePromise('ArcivaShare', 'forget', {})")

            // Still without a server response. The kept answer opens the account.
            switch(false)
            waitFor("project list from this phone", "!!document.querySelector('a[href=\"/library\"]')")
            assertEquals("ok:false,false,true", await(state))
            assertEquals(origin, Server.saved(context))
            assertEquals(TestIdentity.publicKey(identity), Server.key(context))
            assertEquals("session=me", WebCookies(context, origin).read())
            assertEquals(account, library.scope())
            assertEquals("ok:1.jpg", sharedNow())
            assertTrue(rules.enabled)
            assertEquals(listOf(mine), rules.rules)
            assertTrue(loggedOut.isEmpty())
            assertTrue(announced.isEmpty())
        } finally {
            rules.disconnect()
            rules.save("me", emptyList())
            BackupSchedule.update(context)
            SharedPhotos.folder(context).forgetAll(Offline.known(context))
        }
    }

    @Test
    fun aLateAnswerCannotChangeTheLoginAfterSwitchingTwice() {
        openSignedIn()
        val old = Offline.server!!
        val release = CountDownLatch(1)
        late.set(release)
        val answer = CompletableFuture.supplyAsync { old.answer("/auth/me")!!.status }
        try {
            val until = System.currentTimeMillis() + 20_000
            while (late.get() != null && System.currentTimeMillis() < until) Thread.sleep(50)
            assertNull("Nobody asked the server.", late.get())
            assertTrue(Offline.switchLibrary(context, phone = true, moved = null))
            assertFalse(Offline.switchLibrary(context, phone = true, moved = null))
            assertTrue(Offline.switchLibrary(context, phone = false, moved = null))
            openAgain()
        } finally {
            release.countDown()
        }
        assertEquals(200, answer.get(20, TimeUnit.SECONDS))
        assertEquals("me", Offline.account(context))
        assertEquals("session=me", WebCookies(context, origin).read())
    }

    /** After a logout that leaves the library to the phone. */
    @Test
    fun leavingAServerCanLeadToThePhoneAlone() {
        Server.save(context, origin)
        open()
        waitFor("page of the server", "location.origin", "\"$origin\"")
        run("Capacitor.nativePromise('ArcivaServer', 'disconnect', {settings: {}, alone: true}); 1")
        waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
        assertEquals("ok:true", await("Capacitor.nativePromise('ArcivaServer', 'state').then(r => r.alone)"))
    }

    /** The app can end right after the address was saved, before any page has got the settings. */
    @Test
    fun settingsAreNotLostIfTheAppEndsWhileTheAddressChanges() {
        val settings = JSONObject().put("arciva-theme-mode", "dark").put("workspace:left-width", "322")
        Server.save(context, origin, moved = MovedSettings.pack(settings))
        open()
        waitFor("page of the server", "location.origin", "\"$origin\"")
        assertEquals("\"dark\"", run("localStorage.getItem('arciva-theme-mode')"))
        assertEquals("\"322\"", run("localStorage.getItem('workspace:left-width')"))
    }

    @Test
    fun choosesAServerAndShowsItsLogin() {
        open()
        waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
        val connect = "[...document.querySelectorAll('button')].find(b => /Connect with your server|Mit deinem Server verbinden/.test(b.textContent))"
        waitFor("choose a server", "!!$connect")
        run("$connect.click()")
        waitFor("form for the address", "!!document.querySelector('input[name=address]')")
        val refused = await("Capacitor.nativePromise('ArcivaServer', 'connect', {address: 'http://127.0.0.1:1'})")
        assertTrue(refused, refused.startsWith("error:No server answers"))
        assertNull(Server.saved(context))
        photograph("connect")
        // The login of an earlier server at the same host.
        WebCookies(context, origin).write("session=earlier; Max-Age=600; HttpOnly; Path=/")

        // As a user does it.
        run(
            """(() => {
                const input = document.querySelector('input[name=address]')
                input.value = '127.0.0.1:${server.port}'
                input.form.requestSubmit()
            })()""",
        )
        waitFor("page of the server", "location.origin", "\"$origin\"")
        waitFor("login", "!!document.querySelector('input[type=password]')")
        assertEquals(origin, Server.saved(context))
        assertTrue("$paths", paths.any { it.startsWith("/health") })
        assertEquals(emptyList<String>(), askedWith.toList())
        assertEquals("session=earlier", WebCookies(context, origin).read())
        photograph("login")
    }

    @Test
    fun interfaceComesFromTheAppAndDataFromTheServer() {
        Server.save(context, origin)
        open()
        waitFor("login", "!!document.querySelector('input[autocomplete=current-password]')")
        assertEquals("ok:200", await("fetch('/v1/login', {method: 'POST'}).then(r => r.status)"))
        val echo = await("fetch('/v1/echo', {method: 'POST', body: 'hello'}).then(r => r.text())")
        assertEquals("ok:session=secret|hello", echo)
        // A page inside the app is no file, and must not be asked from the server.
        assertEquals("ok:text/html", await("fetch('/library').then(r => r.headers.get('content-type').split(';')[0])"))

        val paths = generateSequence { server.takeRequest(1, TimeUnit.SECONDS) }.map { it.path!!.substringBefore('?') }.toList()
        assertTrue(paths.toString(), "/auth/me" in paths)
        assertTrue(paths.toString(), "/auth/signup" in paths)
        assertTrue(paths.toString(), paths.all(ServerRequests::isForServer))
    }

    @Test
    fun showsWhatItKnowsWithoutAConnection() {
        openSignedIn()
        val projects = "fetch('/v1/projects').then(r => r.json()).then(x => x[0].title)"
        assertEquals("ok:Summer", await(projects))

        reachable = false
        assertEquals("ok:Summer", await(projects))
        assertEquals("ok:503", await("fetch('/v1/looks?never=asked').then(r => r.status)"))
        waitFor("message", "document.body.innerText.includes('No connection.')")
        // As after a new start of the app. The page from before may still be there for a moment.
        run("window.isOld = true")
        open()
        waitFor("page without a connection", "!window.isOld && location.origin === '$origin'")
        assertEquals("ok:me", await("fetch('/auth/me').then(r => r.json()).then(x => x.id)"))

        reachable = true
        await("Capacitor.nativePromise('ArcivaOffline', 'clear', {})")
        reachable = false
        assertEquals("ok:503", await("fetch('/v1/projects').then(r => r.status)"))
    }

    @Test
    fun sendsNoLoginToAnotherServerWithTheSameAddress() {
        key = newKey()
        Server.save(context, origin)
        open()
        waitFor("login", "!!document.querySelector('input[type=password]')")
        assertEquals("ok:200", await("fetch('/v1/login', {method: 'POST'}).then(r => r.status)"))
        paths.clear()

        // As in a foreign network.
        key = newKey()
        Server.forgetAnswers()
        assertEquals("ok:502", await("fetch('/v1/echo', {method: 'POST', body: 'hello'}).then(r => r.status)"))
        assertTrue(paths.toString(), paths.all { it.startsWith("/health") })
        // Nor does it help to have no key at all.
        key = null
        assertEquals("ok:502", await("fetch('/v1/echo').then(r => r.status)"))
        assertTrue(paths.toString(), paths.all { it.startsWith("/health") })
        // The question itself carries no login either, and its answer brings none.
        assertTrue(paths.size >= 2)
        assertEquals(emptyList<String>(), askedWith.toList())
        assertEquals("session=secret", WebCookies(context, origin).read())
    }

    /** Asking who answers at an address takes no login along and brings none, also after a redirect. */
    @Test
    fun askingAnAddressCarriesNoLogin() {
        openSignedIn()
        assertNoCookieHandler()
        assertEquals("ok:200", await("fetch('/v1/login', {method: 'POST'}).then(r => r.status)"))
        // The interface starts anew, as after each change of the server.
        open()
        waitFor("page of the server", "location.origin", "\"$origin\"")
        waitFor("Capacitor", "typeof Capacitor.nativePromise === 'function'")
        assertNoCookieHandler()

        // Cookies do not depend on the port, so this server could get those of the other one.
        val entrance = MockWebServer()
        entrance.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                request.getHeader("Cookie")?.let { askedWith += it }
                return MockResponse().setResponseCode(302).setHeader("Location", "$origin/health").setHeader("Set-Cookie", "session=foreign; Path=/")
            }
        }
        entrance.start()
        try {
            paths.clear()
            assertEquals(origin, Server.find("http://127.0.0.1:${entrance.port}").origin)
            assertEquals(1, entrance.requestCount)
            assertTrue("$paths", paths.any { it.startsWith("/health") })
            assertEquals(emptyList<String>(), askedWith.toList())
            assertEquals("session=secret", WebCookies(context, origin).read())
        } finally {
            entrance.shutdown()
        }
    }

    /** One would add the cookies of the page to every request of the app, as the plugin of Capacitor does. */
    private fun assertNoCookieHandler() {
        var handler: CookieHandler? = null
        instrumentation.runOnMainSync { handler = CookieHandler.getDefault() }
        assertNull(handler)
        // Its script works without it, and the page has its own cookies as usual.
        assertEquals("\"undefined\"", run("typeof window.CapacitorCookiesAndroidInterface"))
        assertEquals("true", run("document.cookie = 'plain=1; path=/'; document.cookie.split('; ').includes('plain=1')"))
        assertEquals("\"\"", run("document.cookie = 'plain=; path=/; max-age=0'; document.cookie"))
    }

    /** The backup and the pictures without a connection ask the server past the WebView. */
    @Test
    fun theAppItselfSendsTheLoginAndKeepsALongerOne() {
        openSignedIn()
        assertEquals("ok:200", await("fetch('/v1/login', {method: 'POST'}).then(r => r.status)"))
        generateSequence { server.takeRequest(1, TimeUnit.SECONDS) }.count()

        prolonged = "second"
        assertEquals("ok:200", await("fetch('/v1/projects').then(r => r.status)"))
        assertEquals("session=second", WebCookies(context, origin).read())
        prolonged = "third"
        assertEquals("me", ArcivaApi(origin, WebCookies(context, origin)) { Server.check(context, origin) }.account())
        assertEquals("session=third", WebCookies(context, origin).read())

        val sent = generateSequence { server.takeRequest(1, TimeUnit.SECONDS) }.filter { it.path in setOf("/auth/me", "/v1/projects") }
            .map { it.path to it.getHeader("Cookie") }.toList()
        assertEquals("$sent", setOf("/auth/me", "/v1/projects"), sent.map { it.first }.toSet())
        assertTrue("$sent", sent.all { it.second?.startsWith("session=") == true })
    }

    /**
     * Notes every request that wants to leave the phone, of the page and of the code. They end at
     * a proxy that only this app uses, so nothing of the system is among them. The server of the
     * test has an address of the phone itself, and is asked past the proxy.
     */
    private inner class Outside : AutoCloseable {
        val asked = CopyOnWriteArrayList<String>()
        private val before = ProxySelector.getDefault()
        private val proxy = MockWebServer()

        init {
            proxy.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    asked += request.requestLine
                    return MockResponse().setResponseCode(502)
                }
            }
            proxy.start()
            ProxySelector.setDefault(object : ProxySelector() {
                override fun select(uri: URI): List<Proxy> =
                    listOf(if (uri.host == "127.0.0.1") Proxy.NO_PROXY else Proxy(Proxy.Type.HTTP, InetSocketAddress("127.0.0.1", proxy.port)))
                override fun connectFailed(uri: URI, address: SocketAddress, error: IOException) = Unit
            })
            assertTrue(WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE))
            listenToWebView()
        }

        /**
         * The WebView has only one proxy, and `WayOut` sets or removes it whenever the app opens. So
         * this is needed again after each `open`, once its page is there. Without a server, it takes
         * the place of the proxy that is not there, which would hide what `ServerRequests` lets
         * through. That proxy has a test of its own, `theWebViewSendsNothingWithoutAServer`.
         */
        fun listenToWebView() {
            val changed = CountDownLatch(1)
            // As the first test, this also starts the WebView, which only the main thread can.
            InstrumentationRegistry.getInstrumentation().runOnMainSync {
                ProxyController.getInstance().setProxyOverride(
                    ProxyConfig.Builder().addProxyRule("127.0.0.1:${proxy.port}").build(),
                    Runnable::run,
                    changed::countDown,
                )
            }
            assertTrue(changed.await(20, TimeUnit.SECONDS))
        }

        override fun close() {
            val changed = CountDownLatch(1)
            ProxyController.getInstance().clearProxyOverride(Runnable::run, changed::countDown)
            changed.await(20, TimeUnit.SECONDS)
            ProxySelector.setDefault(before)
            proxy.shutdown()
        }
    }

    /**
     * Asks for something of these addresses in each way that a page has. Each way has a name of
     * its own under `page.example`, because a proxy only hears the name of an https address.
     */
    private fun askFor(vararg hosts: String) {
        for (host in hosts) {
            run(
                """(() => {
                    const at = (way) => '$host/x'.replace('page.example', way + '.page.example');
                    new Image().src = at('picture');
                    fetch(at('fetch'), {mode: 'no-cors'}).catch(() => 0);
                    navigator.sendBeacon(at('beacon'), 'x');
                    const frame = document.createElement('iframe');
                    frame.src = at('frame');
                    document.body.append(frame);
                    try { new WebSocket(at('socket').replace('http', 'ws')) } catch { }
                })()""",
            )
        }
    }

    @Test
    fun nothingLeavesAPhoneWithoutAServer() = Outside().use { outside ->
        // With a server, every way out is seen. Otherwise an empty list would say nothing. Only a
        // frame is missing here, because the page may never have one, see `build.gradle.kts`.
        openSignedIn()
        outside.listenToWebView()
        askFor("http://page.example")
        runCatching { (URL("http://code.example/").openConnection() as HttpURLConnection).responseCode }
        for (host in listOf("picture", "fetch", "beacon", "socket").map { "$it.page.example" } + "code.example") {
            val end = System.currentTimeMillis() + 60_000
            while (outside.asked.none { host in it } && System.currentTimeMillis() < end) Thread.sleep(250)
            assertTrue("$host is not among ${outside.asked}", outside.asked.any { host in it })
        }

        Server.save(context, null)
        open()
        waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
        val local = "[...document.querySelectorAll('button')].find(b => /Use on this phone|Auf diesem Handy verwenden/.test(b.textContent))"
        waitFor("choose this phone", "!!$local")
        run("$local.click()")
        waitFor("projects of the phone", "!!document.querySelector('main') && !document.querySelector('input[type=password], input[name=address]')")
        outside.listenToWebView()
        outside.asked.clear()
        paths.clear()
        // The first page is loaded while the app still starts.
        askFor("https://page.example", "http://page.example", origin)
        Thread.sleep(3_000)
        for (path in listOf("/", "/library", "/this-phone", "/map")) {
            // What still runs in the page before gets no answer any more, and "/" is already open.
            run("window.isBefore = true; location.assign('$path')")
            waitFor("page $path", "!window.isBefore && location.pathname === '$path' && !!document.querySelector('header')")
            askFor("https://page.example", "http://page.example", origin)
            assertEquals("ok:504", await("fetch('/v1/projects').then(r => r.status)"))
            Thread.sleep(3_000)
        }
        // The WebView asks this one by itself, past `ServerRequests`. Only the proxy that is not there
        // stops it, and `outside` is in its place here. See `theWebViewSendsNothingWithoutAServer`.
        val forms = "CONNECT content-autofill.googleapis.com:443 "
        assertEquals(emptyList<String>(), outside.asked.filterNot { it.startsWith(forms) })
        assertEquals(emptyList<String>(), paths.toList())
    }

    /**
     * What the page asks the app, and what the page itself writes. `quiet-log.sh` looks at the same
     * for an app as users get it. Then once more with the log of Capacitor on: only a test that
     * finds the contents there can say that they are missing.
     */
    @Test
    fun writesNoContentsIntoTheLogOfThePhone() {
        val before = shell("getprop log.tag").trim()
        try {
            openSignedIn()
            val quiet = logOf("quiet")
            assertEquals(quiet, emptyList<String>(), CONTENTS.filter { "$it-quiet" in quiet })
            assertFalse(quiet, "methodData" in quiet || "Capacitor/Console" in quiet)

            Logger.init(CapConfig.Builder(context).setLoggingEnabled(true).create())
            try {
                logOf("loud") { log -> CONTENTS.all { "$it-loud" in log } }
            } finally {
                Logger.init(CapConfig.Builder(context).setLoggingEnabled(false).create())
            }
        } finally {
            shell("setprop log.tag ${before.ifEmpty { "V" }}")
        }
    }

    /**
     * The log of this app, after the page has asked and written something with this name. The
     * questions have the lowest level. Some phones leave it out, and set `log.tag` back by themselves
     * after some seconds. So the page does it again until the log has the own lines of that level
     * from before and after it.
     */
    private fun logOf(name: String, isEnough: (String) -> Boolean = { true }): String {
        val end = System.currentTimeMillis() + 60_000
        var log = ""
        while (System.currentTimeMillis() < end) {
            shell("setprop log.tag V")
            val round = System.nanoTime()
            Log.v("ArcivaTest", "before-$round")
            assertEquals(
                "ok:true",
                await("Capacitor.nativePromise('ArcivaLibrary', 'loginMark', {email: 'asked-$name@example.com'}).then(x => !!x.mark)"),
            )
            run("console.log('said-$name'); console.error('failed-$name', new Error('picture.jpg')); 1")
            // The page hands over its lines by itself, a little later than the script ends.
            Thread.sleep(1_000)
            Log.v("ArcivaTest", "after-$round")
            Thread.sleep(500)
            log = shell("logcat -d --pid=${Process.myPid()}")
            if ("before-$round" in log && "after-$round" in log && isEnough(log)) return log
        }
        throw AssertionError("The log of $name does not show enough: ${log.takeLast(2_000)}")
    }

    /** `safeBrowsingEnabled` is off there, because the WebView only shows files of the app. */
    @Test
    fun linksLeaveThePageToTheBrowserOfThePhone() {
        Server.startAlone(context)
        open()
        waitFor("projects of the phone", "location.origin === '${Server.NONE}' && !!document.querySelector('main') && !document.querySelector('input[name=address]')")
        val browser = IntentFilter(Intent.ACTION_VIEW).apply { addDataScheme("https"); addDataScheme("http") }
        // The browser itself is not opened.
        val monitor = instrumentation.addMonitor(browser, null, true)
        try {
            val ways = listOf(
                "location.assign('https://page.example/1')",
                "window.open('https://page.example/2', '_blank', 'noopener')",
                "document.body.appendChild(Object.assign(document.createElement('a'), {href: 'http://page.example/3', target: '_blank'})).click()",
            )
            ways.forEachIndexed { index, way ->
                run("$way; 1")
                val end = System.currentTimeMillis() + 20_000
                while (monitor.hits <= index && System.currentTimeMillis() < end) Thread.sleep(100)
                assertEquals(way, index + 1, monitor.hits)
                assertEquals("\"${Server.NONE}\"", run("location.origin"))
            }
        } finally {
            instrumentation.removeMonitor(monitor)
        }
    }

    /**
     * What the WebView does by itself does not come to a test as a request: it asks a server of
     * Google how to fill in a form, and lets the services of Google Play look up each address. And a
     * proxy as in `Outside` would take the place of the one that closes the way. So this counts what
     * Android says that was sent for the app.
     */
    @Test
    fun theWebViewSendsNothingWithoutAServer() {
        fun sent() = TrafficStats.getUidTxBytes(Process.myUid())
        fun packets() = TrafficStats.getUidTxPackets(Process.myUid())
        // An address that is nowhere. The first packet to it counts, also without the internet.
        val ask = "fetch('http://192.0.2.1/' + Math.random(), {mode: 'no-cors'}).catch(() => 0); 1"
        // The WebView remembers what it was told, so each form is a new one.
        val addForm = """(() => {
            const form = document.createElement('form');
            for (const name of ['street', 'town', 'phone', 'mail'])
                form.append(Object.assign(document.createElement('input'), {name: name + Math.random().toString(36).slice(2)}));
            document.body.append(form);
            form.querySelector('input').focus();
            return 1;
        })()"""
        openSignedIn()
        val before = sent()
        assertNotEquals("Android counts nothing", TrafficStats.UNSUPPORTED.toLong(), before)
        run(ask)
        val end = System.currentTimeMillis() + 30_000
        while (sent() == before && System.currentTimeMillis() < end) Thread.sleep(250)
        assertTrue("What leaves the phone is not counted", sent() > before)

        Server.save(context, null)
        open()
        val button = { name: String -> "[...document.querySelectorAll('button')].find(b => /$name/.test(b.textContent))" }
        val (phone, address) = button("Use on this phone|Auf diesem Handy verwenden") to button("Connect with your server|Mit deinem Server verbinden")
        waitFor("page without a server", "location.origin === '${Server.NONE}' && !!$address")
        // What was on its way before has an end.
        Thread.sleep(5_000)
        val (bytes, count) = sent() to packets()
        // Nobody has chosen anything yet, and the form for the address is one as well.
        run("$address.click()")
        waitFor("form for the address", "!!document.querySelector('input[name=address]')")
        assertEquals("1", run(addForm))
        Thread.sleep(4_000)
        run("window.isBefore = true; location.reload()")
        waitFor("choose this phone", "!window.isBefore && !!$phone")
        run("$phone.click()")
        waitFor("projects of the phone", "!!document.querySelector('main') && !document.querySelector('input[type=password], input[name=address]')")
        // Nobody has looked up the last ones before.
        for (path in listOf("/library", "/this-phone") + List(3) { "/page-${System.nanoTime() + it}" }) {
            run("window.isBefore = true; location.assign('$path')")
            waitFor("page $path", "!window.isBefore && location.pathname === '$path' && !!document.querySelector('header')")
            assertEquals("1", run(addForm))
            run(ask)
            Thread.sleep(4_000)
        }
        // A try at the proxy that is not there also counts, but has only the 60 bytes of its head.
        // Whoever sends something has larger packets.
        val (moreBytes, morePackets) = sent() - bytes to packets() - count
        assertTrue("$moreBytes bytes in $morePackets packets", moreBytes <= 60 * morePackets)
    }

    @Test
    fun aSmuggledScriptGetsNothing() {
        Server.save(context, origin)
        open()
        waitFor("login", "!!document.querySelector('input[type=password]')")
        // Parts of Capacitor that the interface does not use. The one for cookies is not even there.
        for (call in listOf("'CapacitorHttp', 'get', {url: '$origin/health'}", "'WebView', 'getServerBasePath', {}", "'CapacitorCookies', 'getCookies', {url: '$origin'}")) {
            val answer = await("Capacitor.nativePromise($call)")
            assertTrue(answer, answer.startsWith("error:"))
        }
        assertEquals("ok:false", await("Capacitor.nativePromise('ArcivaBackup', 'status', {}).then(x => x.enabled)"))

        val file = File(context.cacheDir, "somewhere.txt").apply { writeText("secret") }
        assertEquals("ok:404", await("fetch('/_capacitor_file_${file.path}').then(r => r.status)"))

        run("(() => { const s = document.createElement('script'); s.textContent = 'window.smuggled = true'; document.head.append(s) })()")
        assertEquals("false", run("window.smuggled === true"))
    }

    @Test
    fun closesWhatIsOpenBeforeItGoesBack() {
        Server.save(context, origin)
        open()
        // The page is complete before the interface is there, which waits for its texts.
        waitFor("interface", "document.getElementById('root')?.hasChildNodes() === true")
        run(
            """(() => {
                const dialog = document.createElement('div')
                dialog.setAttribute('role', 'dialog')
                dialog.textContent = 'open'
                dialog.addEventListener('keydown', () => dialog.remove())
                document.body.append(dialog)
            })()""",
        )
        waitForFocus()
        shell("input keyevent KEYCODE_BACK")
        waitFor("closed dialog", "document.querySelector('[role=dialog]') === null")
        // Then there is nothing left, and only an app in front answers.
        shell("input keyevent KEYCODE_BACK")
        val end = System.currentTimeMillis() + 30_000
        while (run("1") != null && System.currentTimeMillis() < end) Thread.sleep(250)
        assertNull(run("1"))
    }

    @Test
    fun followsTheModeOfThePhone() {
        val dark = "matchMedia('(prefers-color-scheme: dark)').matches"
        try {
            for (mode in listOf("yes" to "true", "no" to "false")) {
                shell("cmd uimode night ${mode.first}")
                open()
                waitFor("dark mode ${mode.first}", dark, mode.second)
            }
        } finally {
            shell("cmd uimode night auto")
        }
    }

    @Test
    fun takesPhotosThatOtherAppsShare() {
        signedIn = true
        Server.save(context, origin)
        val photo = File(context.externalCacheDir, "shared-test.jpg")
        photo.outputStream().use {
            Bitmap.createBitmap(300, 200, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, it)
        }
        val target = "/storage/emulated/0/Pictures/shared-test-${System.currentTimeMillis()}.jpg"
        shell("mkdir -p /sdcard/Pictures")
        shell("cp ${photo.path} $target")
        for (permission in PhoneMedia.permissions()) {
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName, permission)
        }
        try {
            val found = CompletableFuture<Uri?>()
            MediaScannerConnection.scanFile(context, arrayOf(target), null) { _, uri -> found.complete(uri) }
            val shared = found.get(30, TimeUnit.SECONDS)!!
            // Nobody may make Arciva read its own files for them.
            val own = FileProvider.getUriForFile(context, "${context.packageName}.files", File(context.cacheDir, "outgoing/a/b.jpg"))
            context.startActivity(
                Intent(Intent.ACTION_SEND_MULTIPLE).setClass(context, MainActivity::class.java).setType("image/*")
                    .putParcelableArrayListExtra(Intent.EXTRA_STREAM, arrayListOf(shared, own))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
            )
            waitFor(
                "import",
                "location.pathname === '/share' && document.querySelector('h1')?.innerText === 'Import' && " +
                    "document.querySelector('main h2[aria-label=\"Import 1 photo\"]')?.innerText === '1 photo'",
            )
            val first = "Capacitor.nativePromise('ArcivaShare', 'photos', {}).then(x => x.photos.length + ' ' + x.photos[0].name)"
            assertEquals("ok:1 ${target.substringAfterLast('/')}", await(first))
            val size = "Capacitor.nativePromise('ArcivaShare', 'photos', {}).then(x => fetch('/_phone/shared/' + x.photos[0].key)).then(r => r.blob()).then(b => b.size)"
            assertEquals("ok:${photo.length()}", await(size))
            await("Capacitor.nativePromise('ArcivaShare', 'forget', {})")
            assertEquals("ok:0", await("Capacitor.nativePromise('ArcivaShare', 'photos', {}).then(x => x.photos.length)"))
        } finally {
            shell("rm $target")
        }
    }

    /** As if another app had shared a photo while this account, or nobody, was known. */
    private fun putShared(number: Int, known: String?) {
        val key = "1766600000000-%04d.image.jpeg".format(number)
        val folder = SharedPhotos.folder(context)
        folder.begin(key).apply { mkdirs() }.resolve("$number.jpg").writeText("$number")
        folder.keep(key, known) { null }
    }

    private fun sharedNow() = await("Capacitor.nativePromise('ArcivaShare', 'photos', {}).then(x => x.photos.map((p) => p.name).join())")

    private fun waitForNotice(isThere: Boolean) =
        waitFor("notice: $isThere", "document.body.innerText.includes('No connection')", "$isThere")

    /** The interface as it starts without the one of before, with an app that has heard nothing yet. */
    private fun openAgain() {
        // The previous page can still answer while Android starts the next activity.
        run("window.isBefore = true")
        open()
        waitFor("page of the account", "!window.isBefore && !!document.querySelector('a[href=\"/library\"]')")
    }

    /** The server is on this phone, so it would answer. But Arciva asks nobody without a network. */
    @Test
    fun saysThatNoNetworkIsThere() {
        openSignedIn()
        waitForNotice(false)
        run("window.told = []; addEventListener('arciva:connection', (event) => window.told.push(event.connected))")
        TestWifi.none {
            // The app was open, and nobody has asked for it.
            waitFor("news of the app", "window.told.includes(false)")
            waitForNotice(true)
            openAgain()
            waitForNotice(true)
            reachable = false
        }
        // The network is back, and the server is not.
        Thread.sleep(3_000)
        waitForNotice(true)
        reachable = true
        waitForNotice(false)
    }

    /** At home without the internet, the server is there. */
    @Test
    fun saysNothingInAWifiThatAndroidHasNotChecked() {
        openSignedIn()
        TestWifi.unchecked {
            openAgain()
            assertEquals("ok:true", await("Capacitor.nativePromise('ArcivaOffline', 'status', {}).then(x => x.connected)"))
            Thread.sleep(3_000)
            waitForNotice(false)
        }
    }

    /** Without a server, no connection is missing. */
    @Test
    fun missesNoConnectionWithoutAServer() {
        context.getSharedPreferences("server", Context.MODE_PRIVATE).edit().putBoolean("alone", true).commit()
        TestWifi.none {
            open()
            waitFor("page of the app", "typeof Capacitor === 'object' && document.readyState === 'complete' && !!document.body.innerText")
            assertEquals("ok:true", await("Capacitor.nativePromise('ArcivaOffline', 'status', {}).then(x => x.connected)"))
            Thread.sleep(2_000)
            waitForNotice(false)
        }
    }

    private fun use(account: String) = await("Capacitor.nativePromise('ArcivaOffline', 'use', {account: '$account'})")

    @Test
    fun sharedPhotosAreOnlyForTheirAccount() {
        openSignedIn()
        putShared(1, Offline.known(context))
        assertEquals("ok:1.jpg", sharedNow())
        val picture = "fetch('/_phone/shared/1766600000000-0001.image.jpeg').then(r => r.status)"
        assertEquals("ok:200", await(picture))

        // The login ends on the server, and somebody else logs in.
        signedIn = false
        assertEquals("ok:401", await("fetch('/auth/me').then(r => r.status)"))
        assertNull(Offline.known(context))
        assertEquals("ok:", sharedNow())
        use("other")
        assertEquals("ok:", sharedNow())
        assertEquals("ok:404", await(picture))
        // It is still there for its own account.
        use("me")
        assertEquals("ok:1.jpg", sharedNow())

        // After a logout, it is gone, and what comes now is for the next login.
        await("Capacitor.nativePromise('ArcivaOffline', 'clear', {})")
        putShared(2, null)
        assertEquals("ok:", sharedNow())
        use("other")
        assertEquals("ok:2.jpg", sharedNow())
        use("me")
        assertEquals("ok:", sharedNow())
    }

    /** Without a server, the gallery keeps them, and no login that follows gets any. */
    @Test
    fun sharedPhotosStayOnAPhoneWithoutAServer() {
        for (permission in PhoneMedia.permissions()) {
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName, permission)
        }
        Server.startAlone(context)
        open()
        waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
        val bytes = ByteArrayOutputStream().also {
            val colors = IntArray(300 * 200) { (Math.random() * 0xffffff).toInt() or (0xff shl 24) }
            Bitmap.createBitmap(colors, 300, 200, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, it)
        }.toByteArray()
        fun share(number: Int) {
            val key = "1766600000000-%04d.image.jpeg".format(number)
            val folder = SharedPhotos.folder(context)
            folder.begin(key).apply { mkdirs() }.resolve("shared-$number.jpg").writeBytes(bytes)
            folder.keep(key, Offline.known(context)) { null }
        }
        fun save(number: Int) = await(
            "Capacitor.nativePromise('ArcivaShare', 'save', {key: '1766600000000-%04d.image.jpeg'})".format(number) +
                ".then(f => Capacitor.nativePromise('ArcivaShare', 'add', {files: [f]}).then(r => f.volume + ' ' + f.id + ' ' + r.photos[0]))",
        )
        share(1)
        share(2)
        assertEquals("ok:shared-1.jpg,shared-2.jpg", sharedNow())
        val first = save(1)
        val (volume, id, photo) = first.removePrefix("ok:").split(' ').also { assertEquals(first, 3, it.size) }
        val file = ContentUris.withAppendedId(MediaStore.Images.Media.getContentUri(volume), id.toLong())
        try {
            assertTrue(photo, UUID.fromString(photo).toString() == photo)
            val saved = context.contentResolver.openInputStream(MediaStore.setRequireOriginal(file))!!.use { it.readBytes() }
            assertTrue("The bytes are the same", bytes.contentEquals(saved))
            // The gallery has it already.
            assertEquals(first, save(2))

            // Somebody logs in, and gets nothing of it.
            signedIn = true
            Server.save(context, origin, alone = true)
            open()
            waitFor("page of the server", "location.origin === '$origin' && document.readyState === 'complete'")
            use("me")
            assertEquals("ok:", sharedNow())
            assertTrue(await("fetch('/_phone/shared/1766600000000-0001.image.jpeg').then(r => r.status)") == "ok:404")

            // Without the server, they wait as before.
            run("Capacitor.nativePromise('ArcivaServer', 'disconnect', {settings: {}, alone: true}); 1")
            waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
            assertEquals("ok:shared-1.jpg,shared-2.jpg", sharedNow())
            await("Capacitor.nativePromise('ArcivaShare', 'forget', {})")
        } finally {
            context.contentResolver.delete(file, null, null)
        }
    }

    @Test
    fun anotherServerGetsNoSharedPhotos() {
        openSignedIn()
        putShared(1, Offline.known(context))
        run("Capacitor.nativePromise('ArcivaServer', 'disconnect', {}); 1")
        waitFor("choice of the server", "location.host", "\"arciva.invalid\"")
        assertNull(Offline.known(context))
        assertFalse(File(context.noBackupFilesDir, "shared").walk().any(File::isFile))
        assertFalse(File(context.filesDir, "answers").walk().any(File::isFile))
    }

    /** The app has ended right after the account had left, before anything was deleted. */
    @Test
    fun aLogoutThatBrokeOffIsFinishedAtTheNextStart() {
        openSignedIn()
        putShared(1, Offline.known(context))
        val answers = File(context.filesDir, "answers")
        assertTrue(answers.walk().any(File::isFile))
        // A folder that was only partly deleted, and a copy as an earlier version kept it.
        File(answers, "gone-1/list/aa").apply { mkdirs() }.resolve("a").writeText("a")
        File(context.noBackupFilesDir, "shared/1766600000000-0009.image.jpeg").apply { mkdirs() }.resolve("9.jpg").writeText("9")
        Offline.owner!!.leave()

        reachable = false
        run("window.isOld = true")
        open()
        // Only the server can say that nobody is logged in, and nothing of the account is there.
        waitFor("no connection", "!window.isOld && document.body.innerText.includes('No connection')")
        assertEquals("ok:false", await("Promise.resolve(document.body.innerText.includes('me@example.com'))"))
        val left = { listOf(answers, File(context.noBackupFilesDir, "shared")).flatMap { it.walk().filter(File::isFile) } }
        val end = System.currentTimeMillis() + 20_000
        while (left().isNotEmpty() && System.currentTimeMillis() < end) Thread.sleep(250)
        assertEquals(emptyList<File>(), left())
        use("other")
        assertEquals("ok:", sharedNow())
        assertEquals("ok:503", await("fetch('/v1/projects').then(r => r.status)"))
    }

    /** A page that was opened again has a new `OfflineServer`, while the old one still waits. */
    @Test
    fun aLogoutCountsForWhatAnEarlierPageHasAsked() {
        openSignedIn()
        val old = Offline.server!!
        val release = CountDownLatch(1)
        late.set(release)
        val status = CompletableFuture.supplyAsync { old.answer("/auth/me")!!.status }
        val end = System.currentTimeMillis() + 20_000
        while (late.get() != null && System.currentTimeMillis() < end) Thread.sleep(50)
        assertNull("nobody has asked", late.get())

        run("window.isOld = true")
        open()
        waitFor("page opened again", "!window.isOld && location.origin === '$origin'")
        assertNotSame(old, Offline.server)
        signedIn = false
        await("Capacitor.nativePromise('ArcivaOffline', 'clear', {})")
        assertNull(Offline.known(context))
        release.countDown()
        assertEquals(200, status.get(20, TimeUnit.SECONDS))

        assertNull(Offline.known(context))
        assertNull(Offline.owner!!.account)
        assertFalse(CookieManager.getInstance().getCookie(origin).orEmpty().contains("late"))
        assertFalse(File(context.filesDir, "answers").walk().any(File::isFile))
    }

    /** The app ends right after the tap on "Log out", before the server has heard of it. */
    @Test
    fun aLogoutCountsFromTheTapOn() {
        openSignedIn()
        val leaving = { value: String -> await("Capacitor.nativePromise('ArcivaOffline', 'leaving', $value).then(x => x.leaving)") }
        val status = { path: String -> await("fetch('$path').then(r => r.status)") }
        val change = "Capacitor.nativePromise('ArcivaLibrary', 'run', {steps: [{sql: "
        assertEquals("ok:200", await("fetch('/v1/login', {method: 'POST', body: '{}'}).then(r => r.status)"))
        val scope = Library(context).scope()
        assertTrue(
            await("$change \"INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, 'unsent', 'stars')\", values: ['$scope']}]}).then(() => 1)").startsWith("ok:"),
        )
        val cookies = WebCookies(context, origin)

        // Until the app ends, this page still sends the last changes.
        assertEquals("ok:false", leaving("{value: true}"))
        assertEquals("ok:200", status("/auth/me"))
        assertEquals("session=secret", cookies.read())

        reachable = false
        run("window.isOld = true")
        open()
        waitFor("retry without a connection", "!window.isOld && !!document.querySelector('[role=alert] button')")
        assertEquals("false", run("!!document.querySelector('form, input')"))
        assertEquals("ok:true", leaving("{}"))
        for (path in listOf("/auth/me", "/v1/projects")) assertEquals(path, "ok:401", status(path))
        assertNull("The backup has a login", cookies.read())
        assertNull(Offline.known(context))

        // With a connection, the login ends on the server as well.
        loggedOut.clear()
        reachable = true
        run("window.isOld = true")
        open()
        waitFor("login", "!window.isOld && !!document.querySelector('input[type=password]')")
        val end = System.currentTimeMillis() + 60_000
        while (leaving("{}") != "ok:false" && System.currentTimeMillis() < end) Thread.sleep(250)
        assertEquals("ok:false", leaving("{}"))
        assertEquals(listOf("session=secret"), loggedOut.toList())
        assertNull(cookies.read())

        // What was not sent waits for the next login of the same account.
        use("me")
        assertEquals(
            "ok:stars",
            await("$change \"SELECT value FROM facts WHERE scope = ? AND name = 'unsent'\", values: ['$scope']}]}).then(a => a.results[0].rows[0].value)"),
        )
    }

    /** The server has not ended the login, and the user has seen that. */
    @Test
    fun aLogoutThatFailedLeavesTheAccount() {
        openSignedIn()
        await("Capacitor.nativePromise('ArcivaOffline', 'leaving', {value: true})")
        await("Capacitor.nativePromise('ArcivaOffline', 'leaving', {value: false})")
        reachable = false
        run("window.isOld = true")
        open()
        waitFor("page", "!window.isOld && location.origin === '$origin' && !!window.Capacitor")
        assertEquals("ok:me", await("fetch('/auth/me').then(r => r.json()).then(x => x.id)"))
    }

    @Test
    fun hidesThePageUntilItIsUnlocked() {
        Server.save(context, origin)
        val settings = context.getSharedPreferences("lock", Context.MODE_PRIVATE)
        settings.edit().putBoolean("on", true).commit()
        try {
            // Without a code there is nothing to ask for, and nobody is locked out.
            open()
            waitFor("login", "!!document.querySelector('input[type=password]')")
            assertEquals("ok:false", await("Capacitor.nativePromise('ArcivaLock', 'status', {}).then(x => x.enabled)"))
            shell("locksettings set-pin 1234")
            open()
            val end = System.currentTimeMillis() + 30_000
            while (isPageShown() && System.currentTimeMillis() < end) Thread.sleep(250)
            assertFalse("the page can be seen", isPageShown())
        } finally {
            settings.edit().clear().commit()
            shell("locksettings clear --old 1234")
        }
    }

    /** The question of Android lies above the app, which is then only paused. */
    private fun isPageShown(): Boolean {
        var shown = true
        instrumentation.runOnMainSync {
            val stages = listOf(Stage.RESUMED, Stage.PAUSED, Stage.STARTED, Stage.STOPPED)
            val activity = stages.flatMap(ActivityLifecycleMonitorRegistry.getInstance()::getActivitiesInStage)
                .filterIsInstance<MainActivity>().firstOrNull { !it.isFinishing }
            shown = activity?.bridge?.webView?.isShown ?: true
        }
        return shown
    }

    @Test
    fun backsUpAPhotoAsTheCameraMadeIt() {
        // A photo with its place, from another app: Android would remove the place.
        val photo = File(context.externalCacheDir, "backup-test.jpg")
        photo.outputStream().use {
            Bitmap.createBitmap(300, 200, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, it)
        }
        ExifInterface(photo).apply {
            setLatLong(53.54, 9.98)
            saveAttributes()
        }
        val target = "/storage/emulated/0/DCIM/Camera/backup-test-${System.currentTimeMillis()}.jpg"
        shell("mkdir -p /sdcard/DCIM/Camera")
        shell("cp ${photo.path} $target")
        for (permission in PhoneMedia.permissions()) {
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName, permission)
        }
        try {
            // Android finds files of a shell only some time later.
            val found = CompletableFuture<Uri?>()
            MediaScannerConnection.scanFile(context, arrayOf(target), null) { _, uri -> found.complete(uri) }
            assertNotNull("not in the gallery", found.get(30, TimeUnit.SECONDS))
            openSignedIn()
            val status = await("Capacitor.nativePromise('ArcivaBackup', 'change', {enabled: true, mobileData: true}).then(x => x.enabled)")
            assertEquals("ok:true", status)

            // The interface can show it, also before the server has it.
            val id = PhonePictures.idOf(found.get()!!)
            for (size in listOf("", "?size=256")) {
                val picture = "createImageBitmap(await (await fetch('/_phone/$id$size')).blob())"
                assertEquals("ok:3:2", await("(async () => { const p = await $picture; return p.width / p.height === 1.5 ? '3:2' : p.width + 'x' + p.height })()"))
            }
            assertEquals("ok:404", await("fetch('/_phone/image/999999999').then(r => r.status)"))

            val end = System.currentTimeMillis() + 90_000
            val settings = BackupSettings(context)
            while (settings.completedAt == 0L && System.currentTimeMillis() < end) Thread.sleep(250)
            assertTrue("not finished: ${settings.problem}", settings.completedAt > 0)
            val numbers = (1..announced.size).filter { announced[it - 1].getString("filename") == target.substringAfterLast('/') }
            assertEquals("not announced once: $announced", 1, numbers.size)
            val number = numbers.single()
            assertEquals("DCIM/Camera", announced[number - 1].getString("folder"))
            assertEquals("phone", announced[number - 1].getString("source"))
            assertArrayEquals("$number of $announced", photo.readBytes(), arrived[number])

            // Without a connection, an export uses the file that became this photo of the server.
            for ((address, expected) in listOf("" to "300x200", "?pixels=15000" to "150x100")) {
                val answer = await(
                    """(async () => {
                        const r = await fetch('/_phone/original/$number$address'), b = await r.blob()
                        const p = await createImageBitmap(b).catch(e => ({width: e.message, height: ''}))
                        return [r.status, b.type, b.size > 0 ? 'filled' : 'empty', p.width + 'x' + p.height].join(' ')
                    })()""",
                )
                // All that decides about the answer. Once it was not a picture, and nobody could tell why.
                val known = BackupLog.of(context, origin, "me").filesOf("$number")
                val now = "size and time ${shell("stat -c '%s %Y' $target").trim()}, account ${Offline.owner?.account} of ${settings.account}"
                assertEquals("$address, backup $known, $now", "ok:200 image/jpeg filled $expected", answer)
            }
            assertEquals("ok:404", await("fetch('/_phone/original/abc').then(r => r.status)"))

            // Nothing is sent twice.
            val sent = arrived.size
            val again = await("Capacitor.nativePromise('ArcivaBackup', 'status', {}).then(x => x.photos - x.done)")
            assertEquals("ok:0", again)
            assertEquals(sent, arrived.size)
            val rule = "Capacitor.nativePromise('ArcivaBackup', 'status', {}).then(x => x.rules[0])"
            assertEquals("ok:first 0 null true", await("$rule.then(r => r.id + ' ' + r.waiting + ' ' + r.waitsFor + ' ' + (r.lastAt > 0))"))

            // What the user starts comes at once. Android tells about new photos only later.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                val second = "/storage/emulated/0/DCIM/Camera/transfer-test-${System.currentTimeMillis()}.jpg"
                photo.appendBytes(byteArrayOf(1, 2, 3))
                shell("cp ${photo.path} $second")
                try {
                    val shown = CompletableFuture<Uri?>()
                    MediaScannerConnection.scanFile(context, arrayOf(second), null) { _, uri -> shown.complete(uri) }
                    assertNotNull("not in the gallery", shown.get(30, TimeUnit.SECONDS))
                    val before = settings.completedAt
                    var started = false
                    instrumentation.runOnMainSync { started = BackupTransfer.start(context, settings.rules.single(), 1_000) }
                    assertTrue("Android refused the transfer", started)
                    val until = System.currentTimeMillis() + 25_000
                    while (settings.completedAt == before && System.currentTimeMillis() < until) Thread.sleep(100)
                    assertTrue("$announced", announced.any { it.getString("filename") == second.substringAfterLast('/') })
                } finally {
                    shell("rm $second")
                }
            }
            val call = { method: String, answer: String ->
                await("Capacitor.nativePromise('ArcivaPhone', '$method', {days: 0}).then(x => $answer)")
            }
            assertEquals("ok:me 0", call("photos", "x.account + ' ' + x.photos.length"))
            assertEquals("ok:true", call("backedUp", "x.photos > 0"))
            // This server says that it does not have the file any more, so it must stay on the phone.
            assertEquals("ok:0 true", call("free", "x.deleted + ' ' + (x.kept > 0)"))
            assertEquals("ok:0 0", call("withDeleted", "x.photos + ' ' + x.deleted"))
            assertTrue(shell("ls $target").contains("backup-test"))
        } finally {
            BackupSettings(context).disconnect()
            BackupSettings(context).save("me", emptyList())
            BackupSchedule.update(context)
            shell("rm $target")
        }
    }

    /** A server at home without the internet, or behind a filter for names. */
    @Test
    fun backsUpInAWifiThatAndroidHasNotChecked() {
        val photo = File(context.externalCacheDir, "unchecked-test.jpg")
        photo.outputStream().use {
            Bitmap.createBitmap(30, 20, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, it)
        }
        val target = "/storage/emulated/0/DCIM/Camera/unchecked-test-${System.currentTimeMillis()}.jpg"
        shell("mkdir -p /sdcard/DCIM/Camera")
        shell("cp ${photo.path} $target")
        for (permission in PhoneMedia.permissions()) {
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName, permission)
        }
        key = newKey()
        signedIn = true
        val settings = BackupSettings(context)
        try {
            val found = CompletableFuture<Uri?>()
            MediaScannerConnection.scanFile(context, arrayOf(target), null) { _, uri -> found.complete(uri) }
            assertNotNull("not in the gallery", found.get(30, TimeUnit.SECONDS))
            Server.save(context, origin)
            TestWifi.unchecked {
                settings.connect("me", listOf(Rule("first", null, null, null, mobileData = false, from = null)))
                BackupSchedule.run(context, ExistingWorkPolicy.REPLACE)
                Thread.sleep(8_000)
                // The app has never seen the key of this server, so this could be anybody.
                assertEquals(emptyList<String>(), paths.toList())

                // The user opens the app. Its interface asks the server, and the app keeps the key.
                open()
                val end = System.currentTimeMillis() + 60_000
                while (settings.completedAt == 0L && System.currentTimeMillis() < end) Thread.sleep(250)
                assertTrue("not finished: ${settings.problem}, $paths", settings.completedAt > 0)
                val number = announced.indexOfFirst { it.getString("filename") == target.substringAfterLast('/') } + 1
                assertArrayEquals("$announced", photo.readBytes(), arrived[number])
            }
        } finally {
            settings.disconnect()
            settings.save("me", emptyList())
            BackupSchedule.update(context)
            shell("rm $target")
        }
    }

    /** As in a hotel: something answers every question, also those that were meant for the server at home. */
    @Test
    fun aLoginPageGetsNeitherPhotosNorTheLogin() {
        val page = MockResponse().setHeader("Content-Type", "text/html").setBody("<form>Room number</form>")
        val pages = mapOf(
            "page" to page,
            "redirect" to MockResponse().setResponseCode(302).setHeader("Location", "/welcome"),
            "says yes to everything" to MockResponse().setHeader("Content-Type", "application/json").setBody("""{"ok": true, "id": "me"}"""),
        )
        val seen = CopyOnWriteArrayList<RecordedRequest>()
        val settings = BackupSettings(context)
        Server.save(context, origin, Base64.getEncoder().encodeToString(newKey().public.encoded))
        WebCookies(context, origin).write("session=secret; HttpOnly; Path=/; Max-Age=3600")
        assertNotNull(WebCookies(context, origin).read())
        try {
            settings.connect("me", listOf(Rule("first", null, null, null, mobileData = false, from = null)))
            for ((name, answer) in pages) {
                seen.clear()
                Server.forgetAnswers()
                server.dispatcher = object : Dispatcher() {
                    override fun dispatch(request: RecordedRequest) = answer.clone().also { seen += request }
                }
                assertEquals(name, BackupWork.End.AWAY, BackupWork(context, false, { false }, {}).run())
                assertEquals(name, 1, seen.size)
                assertTrue(name, seen.single().path!!.startsWith("/health?nonce="))
                assertNull(name, seen.single().getHeader("Cookie"))
            }
        } finally {
            settings.disconnect()
            settings.save("me", emptyList())
        }
    }

    /** Without a server: rows for the camera, their pictures, and what happens to a changed and a deleted file. */
    @Test
    fun keepsALibraryOfThePhone() {
        val file = "library-test-${System.currentTimeMillis()}"
        // The place of the orientation in the DNG, and its values for a half and a quarter turn.
        val turns = mapOf("180.dng" to 3, "90.dng" to 6)
        val photos = (listOf("jpg", "heic", "dng") + turns.keys).associateWith { "/storage/emulated/0/DCIM/Camera/$file.$it" }
        val turned = File(context.externalCacheDir, "$file.jpg")
        turned.outputStream().use { Bitmap.createBitmap(1200, 800, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, it) }
        ExifInterface(turned).apply {
            setAttribute(ExifInterface.TAG_ORIENTATION, "${ExifInterface.ORIENTATION_ROTATE_90}")
            saveAttributes()
        }
        shell("mkdir -p /sdcard/DCIM/Camera")
        for ((end, target) in photos) {
            val source = File(context.externalCacheDir, "$file.$end")
            if (end != "jpg") {
                val content = instrumentation.context.assets.open("colors.${end.substringAfter('.')}").use { it.readBytes() }
                turns[end]?.let { content[DNG_ORIENTATION] = it.toByte() }
                source.writeBytes(content)
            }
            shell("cp ${source.path} $target")
        }
        for (permission in PhoneMedia.permissions()) {
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName, permission)
        }
        fun scan() {
            val left = CompletableFuture<Unit>()
            var number = photos.size
            MediaScannerConnection.scanFile(context, photos.values.toTypedArray(), null) { _, _ -> if (--number == 0) left.complete(Unit) }
            left.get(30, TimeUnit.SECONDS)
        }
        val call = "Capacitor.nativePromise('ArcivaLibrary', "
        fun rows(what: String, end: String) =
            await("$call'run', {steps: [{sql: \"SELECT $what AS x FROM photos WHERE scope = '' AND name = ? ORDER BY added DESC, state = 'old'\", values: ['$file.$end']}]}).then(a => a.results[0].rows.map(r => r.x).join())").removePrefix("ok:")
        fun picture(id: String, address: String) =
            await("(async () => { const a = await fetch('/_phone/library/$id$address'); if (a.status !== 200) return a.status; const p = await createImageBitmap(await a.blob(), {imageOrientation: 'none'}); return a.headers.get('content-type') + ' ' + p.width + 'x' + p.height })()").removePrefix("ok:")
        // Red, green and blue at two opposite places.
        fun colors(id: String, address: String) = await(
            "(async () => { const p = await createImageBitmap(await (await fetch('/_phone/library/$id$address')).blob(), {imageOrientation: 'none'}); " +
                "const c = document.createElement('canvas'); c.width = p.width; c.height = p.height; const x = c.getContext('2d'); x.drawImage(p, 0, 0); " +
                "return [...x.getImageData(20, 20, 1, 1).data].slice(0, 3) + ',' + [...x.getImageData(p.width - 21, p.height - 21, 1, 1).data].slice(0, 3) })()",
        ).removePrefix("ok:").split(',').map(String::toInt).chunked(3)
        fun isClose(a: List<Int>, b: List<Int>) = a.zip(b).all { (one, other) -> abs(one - other) < 25 }
        try {
            scan()
            open()
            waitFor("page without a server", "location.origin", "\"${Server.NONE}\"")
            // The media list may have been made anew since the last refresh of this device.
            await("$call'refresh', {})")
            val refreshed = await("$call'refresh', {}).then(a => [a.gone, a.replaced, a.left].join())")
            assertTrue(refreshed, refreshed.startsWith("ok:"))
            val id = rows("id", "jpg")
            assertEquals("here 800x1200 0", rows("state || ' ' || width || 'x' || height || ' ' || onServer", "jpg"))
            assertEquals("ok: true", await("$call'status', {}).then(a => a.scope + ' ' + (a.version === ${1 + LibraryDatabase.UPGRADES.size} && a.photos >= 3))"))

            val region = "?part=0.25,0.5,0.5,0.25,800"
            Server.startAlone(context)
            assertEquals("image/jpeg 400x300", picture("region/$id", region))
            assertEquals("400", picture("region/$id", "?part=0,0,2,1,800"))
            assertEquals("415", picture("region/${rows("id", "dng")}", region))
            assertEquals("ok:no-store", await("fetch('/_phone/library/region/$id$region').then(a => a.headers.get('Cache-Control'))"))

            // Same file and ID, but moved to another account, removed or already on the server.
            val db = LibraryDatabase.of(context).writableDatabase
            fun change(scope: String, state: String, sent: Int) = db.execSQL(
                "UPDATE photos SET scope = ?, state = ?, onServer = ? WHERE id = ?", arrayOf<Any>(scope, state, sent, id),
            )
            try {
                change("other account", "here", 0)
                assertEquals("404", picture("region/$id", region))
                change("", "removed", 0)
                assertEquals("404", picture("region/$id", region))
                change("", "here", 1)
                assertEquals("404", picture("region/$id", region))
            } finally {
                change("", "here", 0)
            }

            // Upright, whatever the file says.
            for ((address, expected) in listOf("?size=512" to "341x512", "?size=1024" to "682x1024", "?pixels=15000" to "100x150", "?pixels=9000000" to "800x1200")) {
                assertEquals(address, "image/jpeg $expected", picture(id, address))
                assertEquals("$address again", "image/jpeg $expected", picture(id, address))
            }
            // Android has made this one itself, and rounds in its own way.
            assertTrue(picture(id, "?size=256").matches(Regex("image/jpeg 17[01]x256")))
            for (end in listOf("heic", "dng")) {
                for (address in listOf("?size=256", "?pixels=9000000")) {
                    assertEquals("$end $address", "image/jpeg 240x160", picture(rows("id", end), address))
                }
            }
            assertEquals("image/jpeg 160x240", picture(rows("id", "90.dng"), "?size=256"))
            // The small picture that Android itself makes of such a tiny DNG has only one color.
            for (address in listOf("?size=1024", "?pixels=9000000")) {
                val (first, last) = colors(rows("id", "dng"), address)
                val turnedColors = colors(rows("id", "180.dng"), address)
                assertFalse("the picture has different corners: $first", isClose(first, last))
                assertTrue("$address: $first $last, but $turnedColors", isClose(first, turnedColors[1]) && isClose(last, turnedColors[0]))
                assertEquals("a quarter $address", "image/jpeg 160x240", picture(rows("id", "90.dng"), address))
            }
            assertEquals("400", picture(id, "?size=300"))
            assertEquals("400", picture(id, ""))
            assertEquals("404", picture("0b6f7f0e-8a51-4c1d-9d3e-2f1c7a9b0001", "?size=256"))

            // The page supplies an ID, never a path. Check orientation and the scope again on delivery.
            Server.startAlone(context)
            val files = "Capacitor.nativePromise('ArcivaFiles', "
            val export = await("$files'render', {photo: '$id', name: 'copy.jpg', edits: '{}', edge: 300, quality: 90}).then(r => r.id)")
            val handle = export.removePrefix("ok:")
            val copy = File(context.cacheDir, "outgoing/$handle/copy.jpg")
            assertTrue(export, copy.isFile)
            val bitmap = BitmapFactory.decodeFile(copy.path)
            assertEquals(200, bitmap.width)
            assertEquals(300, bitmap.height)
            bitmap.recycle()
            Server.save(context, origin)
            try {
                assertTrue(await("$files'save', {ids: ['$handle']})").startsWith("error:Unknown file"))
            } finally {
                Server.save(context, null)
            }
            await("$files'release', {ids: ['$handle']})")
            assertFalse(copy.exists())

            // The checksum is that of the file as the camera made it.
            val sum = await("$call'checksum', {ids: ['$id']}).then(a => a.ids['$id'])")
            assertEquals("ok:" + turned.readBytes().let { MessageDigest.getInstance("SHA-256").digest(it) }.joinToString("") { "%02x".format(it) }, sum)
            assertTrue(await("$call'run', {steps: [{sql: \"ATTACH 'x' AS x\"}]})").startsWith("error:"))

            // Another app changes one, and somebody deletes another one.
            run("window.told = 0; Capacitor.addListener('ArcivaLibrary', 'changed', () => window.told++); 1")
            turned.writeBytes("no photo".toByteArray())
            shell("cp ${turned.path} ${photos["jpg"]}")
            shell("rm ${photos["heic"]}")
            scan()
            assertFalse("scanning at rest", GalleryState.of(context).scanning)
            assertEquals("ok:1,1", await("$call'refresh', {}).then(a => [a.gone, a.replaced].join())"))
            assertEquals("gone", rows("state", "heic"))
            assertEquals("here", rows("state", "jpg").split(',').minus("old").single())
            val next = await("$call'run', {steps: [{sql: 'SELECT replacedBy AS x FROM photos WHERE id = ?', values: ['$id']}]}).then(a => a.results[0].rows[0].x)").removePrefix("ok:")
            assertEquals("no longer this content", "404", picture(id, "?size=256"))
            assertEquals("404", picture("region/$id", region))
            assertEquals("cannot be decoded", "415", picture(next, "?pixels=100"))
            waitFor("event", "window.told > 0")
        } finally {
            photos.values.forEach { shell("rm -f $it") }
            scan()
            context.externalCacheDir?.listFiles { it -> it.name.startsWith(file) }?.forEach(File::delete)
        }
    }

    /** The page of the old server is still there for a moment after the user has left it. */
    @Test
    fun aPageOfAnotherServerWritesNoRows() {
        val refresh = "Capacitor.nativePromise('ArcivaLibrary', 'refresh', {})"
        openSignedIn()
        val allowed = await(refresh)
        assertTrue(allowed, allowed.startsWith("ok:"))
        try {
            for (other in listOf(null, "https://other.invalid")) {
                Server.save(context, other)
                assertEquals("error:The server was changed.", await(refresh))
            }
        } finally {
            Server.save(context, null)
        }
    }

    /** Both ways: over the phone, and directly. The project does not exist yet. */
    @Test
    fun importsACardIntoAProject() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        val folder = File(TestCard.root(context), "DCIM/100_FUJI").apply { mkdirs() }
        val photo = ByteArray(700_000) { (it * 7).toByte() }
        File(folder, "DSCF1.RAF").writeBytes(photo)
        File(folder, "DSCF1.JPG").writeBytes(photo.copyOf(5_000))
        File(folder, "DSCF2.CR3").writeBytes(photo.copyOf(6_000))
        File(folder, "INDEX.BDM").writeBytes(photo.copyOf(10))
        val tree = DocumentsContract.buildTreeDocumentUri("${context.packageName}.testcard", "/")
        val title = "Party ${System.currentTimeMillis()}"
        try {
            // The rules belong to an account of this server.
            Server.save(context, origin)
            BackupSettings(context).save("me", listOf(Rule("first", null, null, null, mobileData = true, from = null)))
            openSignedIn()
            // Nobody imports for an account that is not the one that uses the app.
            val others = JSONObject().put("tree", "$tree").put("account", "you")
            assertEquals("error:Somebody else is logged in now.", await("Capacitor.nativePromise('ArcivaCard', 'start', $others)"))
            for ((project, copy) in listOf("7" to true, "8" to false)) {
                announced.clear()
                arrived.clear()
                // The Wi-Fi of the emulator is dead now and then, and only its mobile data is left.
                val options = JSONObject().put("tree", "$tree").put("name", "Card").put("account", "me")
                    .put("project", project).put("title", title).put("copy", copy).put("photos", 3).put("mobileData", true)
                assertEquals("ok:$copy", await("Capacitor.nativePromise('ArcivaCard', 'start', $options).then(x => x.copy)"))
                val end = System.currentTimeMillis() + 90_000
                while (arrived.size < 3 && System.currentTimeMillis() < end) Thread.sleep(250)
                val state = await("Capacitor.nativePromise('ArcivaCard', 'status', {}).then(x => JSON.stringify(x))")
                assertEquals("copy $copy: $state", 3, arrived.size)
                assertEquals(setOf("DSCF1.RAF", "DSCF1.JPG", "DSCF2.CR3"), announced.map { it.getString("filename") }.toSet())
                assertArrayEquals(photo, arrived[1 + announced.indexOfFirst { it.getString("filename") == "DSCF1.RAF" }])
                assertEquals(1, announced.map { it.getString("folder") }.toSet().size)
                assertEquals(3, paths.count { it == "/v1/projects/$project/uploads/init" })
                val finished = "Capacitor.nativePromise('ArcivaCard', 'status', {}).then(x => x.finished)"
                while (await(finished) != "ok:true" && System.currentTimeMillis() < end) Thread.sleep(250)
                assertEquals("ok:true", await(finished))
            }
        } finally {
            TestCard.root(context).deleteRecursively()
            BackupSettings(context).forgetImports()
            BackupSettings(context).save("me", emptyList())
            BackupSchedule.update(context)
            for (place in listOf(BackupQueue.IMPORTS, BackupQueue.IMPORTS_BESIDES)) {
                context.contentResolver.delete(
                    MediaStore.Files.getContentUri("external"),
                    "${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?",
                    arrayOf("$place/$title%"),
                )
            }
        }
    }

    /**
     * Cameras begin again with the same names, and RAW files without compression have the same size.
     * What the app counts as copied must be on the phone, or the user erases the only photo.
     */
    @Test
    fun copiesOtherPhotosWithTheSameNames() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        val folder = File(TestCard.root(context), "DCIM/100CANON").apply { mkdirs() }
        val names = listOf("IMG_1.CR3", "IMG_1.CR2", "IMG_1.JPG")
        val title = "Cards ${System.currentTimeMillis()}"
        val tree = DocumentsContract.buildTreeDocumentUri("${context.packageName}.testcard", "/")
        val options = JSONObject().put("tree", "$tree").put("name", "Card").put("account", "me")
            .put("project", "7").put("title", title).put("copy", true).put("photos", names.size)
        fun put(card: Int) = names.forEachIndexed { index, name ->
            File(folder, name).apply {
                writeBytes(ByteArray(5_000) { (it * 7 + card * 50 + index).toByte() })
                setLastModified(1_700_000_000_000 + card * 86_400_000L)
            }
        }
        fun import() {
            val start = "Capacitor.nativePromise('ArcivaCard', 'start', $options).then(x => x.copy)"
            // The import before says that it has finished a moment before Android has ended its work.
            val end = System.currentTimeMillis() + 60_000
            var answer = await(start)
            while (answer == "error:Another import is still running." && System.currentTimeMillis() < end) {
                Thread.sleep(250)
                answer = await(start)
            }
            assertEquals("ok:true", answer)
            val finished = "Capacitor.nativePromise('ArcivaCard', 'status', {}).then(x => x.finished + ' ' + x.done + ' ' + x.failed.length)"
            while (await(finished) != "ok:true 3 0" && System.currentTimeMillis() < end) Thread.sleep(250)
            assertEquals("ok:true 3 0", await(finished))
        }
        fun copies() = PhoneMedia(context).photos().filter { it.folder == "${BackupQueue.IMPORTS}/$title/DCIM/100CANON" }
        fun bytes() = copies().map { photo -> photo.open().use { it.readBytes() }.toList() }.toSet()
        fun wanted(card: Int) = names.indices.map { index -> List(5_000) { (it * 7 + card * 50 + index).toByte() } }.toSet()
        try {
            Server.save(context, origin)
            openSignedIn()
            put(1)
            import()
            assertEquals(wanted(1), bytes())
            put(2)
            import()
            assertEquals(6, copies().size)
            assertEquals(wanted(1) + wanted(2), bytes())
            // Both cards once more bring nothing new.
            import()
            put(1)
            import()
            assertEquals(6, copies().size)
            // Somebody deletes the copies before they are sent.
            copies().forEach { assertEquals(1, context.contentResolver.delete(it.uri, null, null)) }
            import()
            assertEquals(wanted(1), bytes())
        } finally {
            TestCard.root(context).deleteRecursively()
            BackupSettings(context).forgetImports()
            BackupSchedule.update(context)
            for (place in listOf(BackupQueue.IMPORTS, BackupQueue.IMPORTS_BESIDES)) {
                context.contentResolver.delete(
                    MediaStore.Files.getContentUri("external"),
                    "${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?",
                    arrayOf("$place/$title%"),
                )
            }
        }
    }

    /** The import of a card, as the interface sees it. */
    private inner class CardImports(private val title: String) {
        private var project = 0
        private val status = "Capacitor.nativePromise('ArcivaCard', 'status', {})" +
            ".then(x => [x.finished, x.problem, x.done, x.failed.map(f => f.name + ' ' + f.reason)].join('|'))"

        val folder get() = "${BackupQueue.IMPORTS}/$title $project"

        /** Each has a project of its own, so that nothing of the one before counts. */
        fun begin(copy: Boolean, tree: String) {
            project++
            val options = JSONObject().put("tree", tree).put("name", "Card").put("account", "me")
                .put("title", "$title $project").put("copy", copy).put("photos", 3).put("mobileData", true)
            await("start", options)
        }

        fun tryAgain() = await("tryAgain", JSONObject())

        private fun await(method: String, options: JSONObject) {
            val end = System.currentTimeMillis() + 60_000
            // The import before says that it has finished a moment before Android has ended its work.
            var answer: String
            do {
                answer = await("Capacitor.nativePromise('ArcivaCard', '$method', $options).then(x => x.name)")
            } while (answer == "error:Another import is still running." && System.currentTimeMillis() < end)
            assertEquals("ok:Card", answer)
        }

        fun ends(what: String, expected: String) {
            val end = System.currentTimeMillis() + 60_000
            var last: String
            do {
                Thread.sleep(250)
                last = await(status)
            } while (last != "ok:$expected" && System.currentTimeMillis() < end)
            assertEquals(what, "ok:$expected", last)
        }

        fun clear() {
            TestCard.putIn()
            TestCard.root(context).deleteRecursively()
            BackupSettings(context).forgetImports()
            BackupSchedule.update(context)
            for (place in listOf(BackupQueue.IMPORTS, BackupQueue.IMPORTS_BESIDES)) {
                context.contentResolver.delete(
                    MediaStore.Files.getContentUri("external"),
                    "${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?",
                    arrayOf("$place/$title%"),
                )
            }
        }
    }

    private val cardTree get() = "${DocumentsContract.buildTreeDocumentUri("${context.packageName}.testcard", "/")}"

    /** With another `round`, they are other photos, or the app would know that they were sent already. */
    private fun fillCard(round: Int = 0): List<ByteArray> {
        val folder = File(TestCard.root(context), "DCIM").apply { mkdirs() }
        return listOf("IMG_1.JPG", "IMG_2.CR3", "IMG_3.JPG").mapIndexed { index, name ->
            ByteArray(300_000 + round) { (it * 7 + index).toByte() }.also { File(folder, name).writeBytes(it) }
        }
    }

    private fun copiesIn(folder: String) = PhoneMedia(context).photos()
        .filter { it.folder == "$folder/DCIM" }.map { photo -> photo.open().use { it.readBytes() }.toList() }

    /** One word about the card, and not one about each file that is left. */
    @Test
    fun saysThatTheCardWasPulledOut() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        val imports = CardImports("Pulled ${System.currentTimeMillis()}")
        try {
            openSignedIn()
            var round = 0
            // The backup sends copies at any time, so they come last.
            for (copy in listOf(false, true)) for (inside in listOf(false, true)) {
                val what = "copy $copy, inside a file $inside"
                val photos = fillCard(++round).map { it.toList() }.toSet()
                arrived.clear()
                TestCard.pulledInside = inside
                TestCard.pulledAt = "IMG_2.CR3"
                imports.begin(copy, cardTree)
                imports.ends(what, "true|card-gone|${if (copy) 1 else 0}|")
                // Still without the card.
                imports.tryAgain()
                imports.ends("$what, without the card", "true|card-gone|${if (copy) 1 else 0}|")
                TestCard.putIn()
                imports.tryAgain()
                imports.ends("$what, put in again", "true||3|")
                val there = if (copy) copiesIn(imports.folder) else arrived.values.map { it.toList() }
                assertEquals(what, 3, there.size)
                assertEquals(what, photos, there.toSet())
            }
        } finally {
            imports.clear()
        }
    }

    @Test
    fun goesOnWithoutAFileThatIsLost() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        val imports = CardImports("Lost ${System.currentTimeMillis()}")
        try {
            openSignedIn()
            fillCard()
            for (copy in listOf(true, false)) {
                TestCard.lost = "IMG_2.CR3"
                imports.begin(copy, cardTree)
                imports.ends("copy $copy", "true||3|IMG_2.CR3 The file cannot be read.")
                TestCard.putIn()
                imports.tryAgain()
                imports.ends("copy $copy, once more", "true||3|")
            }
        } finally {
            imports.clear()
        }
    }

    /** The interface would say forever that the photos are imported. */
    @Test
    fun endsAfterAnErrorThatNobodyExpected() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        val imports = CardImports("Error ${System.currentTimeMillis()}")
        try {
            openSignedIn()
            for (copy in listOf(true, false)) {
                // No folder has such an address.
                imports.begin(copy, "content://${context.packageName}.testcard/nothing")
                imports.ends("copy $copy", "true|unexpected|0|")
            }
        } finally {
            imports.clear()
        }
    }

    /**
     * Android knows only some RAW formats, and accepts no others among the photos. Each copy keeps
     * its name, also if there is a file with the same name already, and the backup finds it.
     */
    @Test
    fun copiesEachRawFormat() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        val title = "Formats ${System.currentTimeMillis()}"
        val folder = "${BackupQueue.IMPORTS}/$title/100CANON"
        val formats = ("3fr arw cr2 cr3 crw dcr dng erf fff iiq kdc mef mos mrw nef nrw orf ori pef raf raw rw2 rwl sr2 " +
            "srf srw x3f jpg heic hif avif tif mov mp4 mts m2ts").uppercase().split(' ')
        val copies = PhoneCopies(context) { false }
        fun file(format: String, size: Int) = object : SourceFile {
            override val key = "IMG_1.$format"
            override val version = "$size"
            override val name = key
            override val type = MediaKinds.typeOf(name)!!
            override val folder = "100CANON"
            override val origin = FileOrigin.CARD
            override val size = size.toLong()
            override fun open() = ByteArray(size) { (it * 7).toByte() }.inputStream()
        }
        try {
            for (format in formats) {
                for (size in listOf(700, 900)) {
                    val file = file(format, size)
                    assertNull("$format $size", copies.find(file, folder))
                    assertNotNull(format, copies.copy(file, folder, 1_700_000_000_000) {})
                }
                assertNotNull(format, copies.find(file(format, 700), folder))
                assertNotNull(format, copies.find(file(format, 900), folder))
            }
            // Android looks into the files a little later.
            Thread.sleep(3_000)
            val found = PhoneMedia(context).photos().filter { it.folder == folder }
            assertEquals(
                formats.flatMap { listOf("IMG_1.$it", "IMG_1 (1).$it") }.sorted(),
                found.map { it.name }.sorted(),
            )
            for (photo in found) {
                assertTrue("${photo.name} ${photo.type}", photo.type.startsWith("image/") || photo.type.startsWith("video/"))
                val size = if ("(1)" in photo.name) 900 else 700
                assertArrayEquals(photo.name, ByteArray(size) { (it * 7).toByte() }, photo.open().use { it.readBytes() })
            }
        } finally {
            for (place in listOf(BackupQueue.IMPORTS, BackupQueue.IMPORTS_BESIDES)) {
                context.contentResolver.delete(
                    MediaStore.Files.getContentUri("external"),
                    "${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?",
                    arrayOf("$place/$title%"),
                )
            }
        }
    }

    /**
     * What a page asked just before Android closes it is only done afterwards. An error there ends
     * the whole app, and with it this test. The plugins wait here until the page is gone.
     */
    @Test
    fun survivesQuestionsOfAPageThatIsGone() {
        openSignedIn()
        val calls = listOf(
            "'ArcivaShare', 'photos', {late: true}",
            "'ArcivaLibrary', 'run', {steps: [], late: true}",
            "'ArcivaBackup', 'status', {late: true}",
            "'ArcivaBackup', 'pick', {late: true}",
            "'ArcivaCard', 'choose', {late: true}",
            "'ArcivaOffline', 'photos', {late: true}",
            "'ArcivaOffline', 'refresh', {prefix: '/v1/projects', late: true}",
        )
        val gone = CountDownLatch(1)
        val asked = CountDownLatch(calls.size)
        val done = CountDownLatch(1)
        lateinit var activity: MainActivity
        instrumentation.runOnMainSync {
            activity = ActivityLifecycleMonitorRegistry.getInstance()
                .getActivitiesInStage(Stage.RESUMED).filterIsInstance<MainActivity>().first()
            val usual = activity.bridge.getCallInterceptor("message")!!
            activity.bridge.registerInterceptor("message") { call ->
                usual.intercept(call)
                if (call.optJSONObject("options")?.has("late") == true) asked.countDown()
            }
            activity.bridge.execute { gone.await(60, TimeUnit.SECONDS) }
        }
        try {
            for (call in calls) run("Capacitor.nativePromise($call); 1")
            assertTrue("The calls did not arrive", asked.await(30, TimeUnit.SECONDS))
            instrumentation.runOnMainSync {
                activity.bridge.execute(done::countDown)
                activity.finish()
            }
            val end = System.currentTimeMillis() + 30_000
            while (!activity.isDestroyed && System.currentTimeMillis() < end) Thread.sleep(100)
            // Also waits until the plugins have heard of it.
            instrumentation.runOnMainSync { assertTrue("The page is still there", activity.isDestroyed) }
        } finally {
            gone.countDown()
        }
        assertTrue("The calls were not done", done.await(30, TimeUnit.SECONDS))
        instrumentation.runOnMainSync {}
    }

    /** Goes through Capacitor, which does not take every number. */
    @Test
    fun keepsTheAmountOfTheMonth() {
        openSignedIn()
        val kept = context.getSharedPreferences("mobile-data", Context.MODE_PRIVATE)
        try {
            val megabyte = 1024L * 1024
            for (amount in listOf(megabyte, 2048 * megabyte - 1, 2048 * megabyte, megabyte * megabyte)) {
                val set = "Capacitor.nativePromise('ArcivaOffline', 'setData', {choice: 'pictures', limitBytes: $amount})"
                assertEquals("ok:$amount", await("$set.then(x => x.data.limitBytes)"))
                // What the next start of the app reads.
                assertEquals(amount, kept.getLong("limit", 0))
            }
        } finally {
            kept.edit().clear().commit()
        }
    }

    /** Android closes a page only after the next one is there, which must still hear what happens. */
    @Test
    fun theNextPageHearsOfMobileData() {
        openSignedIn()
        lateinit var first: MainActivity
        instrumentation.runOnMainSync {
            first = ActivityLifecycleMonitorRegistry.getInstance()
                .getActivitiesInStage(Stage.RESUMED).filterIsInstance<MainActivity>().first()
        }
        open()
        val end = System.currentTimeMillis() + 30_000
        while (!first.isDestroyed && System.currentTimeMillis() < end) Thread.sleep(100)
        assertTrue("The first page is still there", first.isDestroyed)
        waitFor("page of the server", "location.origin", "\"$origin\"")
        waitFor("page", "document.readyState === 'complete'")
        run("window.heard = 0; addEventListener('arciva:data', () => window.heard++)")
        // As if the network had changed. A setting makes no difference on a free network.
        instrumentation.runOnMainSync { PhoneData.listener() }
        waitFor("news of mobile data", "window.heard > 0")
    }

    /** Only then may long work show a notification of its own. Otherwise it holds a job. */
    @Test
    fun knowsWhetherItIsOpen() {
        Server.save(context, origin)
        fun becomes(open: Boolean) {
            val end = System.currentTimeMillis() + 30_000
            while (LongWorker.isAppOpen != open && System.currentTimeMillis() < end) Thread.sleep(100)
            assertEquals(open, LongWorker.isAppOpen)
        }
        open()
        becomes(true)
        waitForFocus()
        // A second screen takes the place of the first one, which closes late.
        open()
        waitFor("page", "document.readyState === 'complete'")
        Thread.sleep(3_000)
        becomes(true)
        shell("input keyevent KEYCODE_HOME")
        becomes(false)
    }

    /** Without a job, Android would freeze the app in the background in the middle of a backup. */
    @Test
    fun longWorkHasAJobUntilItEnds() {
        val jobs = context.getSystemService(JobScheduler::class.java)
        val mine = { jobs.allPendingJobs.count { it.service.className == KeepRunning::class.java.name } }
        val none = {
            val end = System.currentTimeMillis() + 5_000
            while (mine() > 0 && System.currentTimeMillis() < end) Thread.sleep(100)
            assertEquals(0, mine())
        }
        repeat(2) {
            val lost = KeepRunning.during(context, -9, WorkNetwork.NONE) {
                assertEquals(1, mine())
                it.isLost
            }
            assertEquals(false, lost)
            none()
        }
        // An error does not leave the job behind.
        assertThrows(IllegalStateException::class.java) {
            KeepRunning.during<Unit>(context, -9, WorkNetwork.NONE) { throw IllegalStateException() }
        }
        none()
        // Android takes it away, as it does after ten minutes. The work hears of it.
        val lost = KeepRunning.during(context, -9, WorkNetwork.NONE) {
            jobs.cancel(-9)
            val end = System.currentTimeMillis() + 5_000
            while (!it.isLost && System.currentTimeMillis() < end) Thread.sleep(50)
            it.isLost
        }
        assertEquals(true, lost)
        none()
    }

    @Test
    fun savesPicturesInTheGallery() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        Server.save(context, origin)
        open()
        waitFor("login", "!!document.querySelector('input[type=password]')")
        val name = "arciva-${System.currentTimeMillis()}.png"
        val saved = await(
            """(async () => {
                const canvas = document.createElement('canvas')
                canvas.width = canvas.height = 700
                const blob = await new Promise(done => canvas.toBlob(done, 'image/png'))
                const files = [new File([blob], '$name', {type: 'image/png'})]
                if (!navigator.canShare({files})) throw new Error('cannot share')
                const call = (method, options) => Capacitor.nativePromise('ArcivaFiles', method, options)
                const {id} = await call('create', {name: '$name', type: 'image/png'})
                const bytes = new Uint8Array(await blob.arrayBuffer())
                for (let i = 0; i < bytes.length; i += 300)
                    await call('append', {id, data: btoa(String.fromCharCode(...bytes.slice(i, i + 300)))})
                await call('save', {ids: [id]})
                // No photo for Android. It must not end the app, and arrives in the downloads.
                const raw = await call('create', {name: '$name.CR3', type: 'image/x-canon-cr3'})
                await call('append', {id: raw.id, data: btoa('raw')})
                await call('save', {ids: [raw.id]})
                return bytes.length
            })()""",
        )
        assertTrue(saved, saved.startsWith("ok:"))
        val images = MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        val columns = arrayOf(MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.RELATIVE_PATH)
        context.contentResolver.query(images, columns, "${MediaStore.MediaColumns.DISPLAY_NAME} = ?", arrayOf(name), null)!!
            .use {
                assertTrue("not in the gallery", it.moveToFirst())
                assertEquals(saved, "ok:${it.getLong(0)}")
                assertEquals("Pictures/Arciva/", it.getString(1))
            }
        context.contentResolver.delete(images, "${MediaStore.MediaColumns.DISPLAY_NAME} = ?", arrayOf(name))
        val downloads = MediaStore.Downloads.EXTERNAL_CONTENT_URI
        val raw = "${MediaStore.MediaColumns.DISPLAY_NAME} = ?"
        assertEquals(1, context.contentResolver.delete(downloads, raw, arrayOf("$name.CR3")))
    }

    private companion object {
        const val DNG_ORIENTATION = 126

        /** What the page of `logOf` asks the app, says and complains about. */
        val CONTENTS = listOf("asked", "said", "failed")
        val UPLOAD = Regex("/v1/uploads/([0-9]+)")
    }
}
