package io.github.jome92.arciva

import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.util.UUID
import org.json.JSONException
import org.json.JSONObject

/**
 * The interface has the address of the server, and the WebView keeps its storage by address. So a new
 * address begins with an empty one. The page hands over its own settings, such as its language, and
 * the page at the next address finds them before its first line runs.
 */
object MovedSettings {
    /** The storage says here which settings it has got last. */
    private const val MARK = "arciva:settings-from"
    private const val MOST = 1_000_000

    /**
     * What the app keeps until the next change of the address. Null if the page has given nothing, or
     * something that no settings can be. A value of null means that the page has none for this name.
     */
    fun pack(settings: JSONObject?): String? {
        if (settings == null) return null
        val values = JSONObject()
        for (name in settings.keys()) {
            if (settings.isNull(name)) values.put(name, JSONObject.NULL)
            else values.put(name, settings.get(name) as? String ?: return null)
        }
        return JSONObject().put("id", "${UUID.randomUUID()}").put("values", values).toString().takeIf { it.length <= MOST }
    }

    /**
     * The storage writes the settings and the mark at once. So whoever ends the app in between gets
     * them again, and whoever has changed one since then keeps it.
     */
    fun script(packed: String): String? = try {
        val moved = JSONObject(packed)
        // As text for the page, so that nothing in it can become a program.
        val text = JSONObject.quote(moved.toString()).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
        """
        (() => {
          if (window !== window.top) return
          const { id, values } = JSON.parse($text)
          if (localStorage.getItem('$MARK') === id) return
          for (const [name, value] of Object.entries(values))
            if (value === null) localStorage.removeItem(name)
            else localStorage.setItem(name, value)
          localStorage.setItem('$MARK', id)
        })()
        """.trimIndent()
    } catch (_: JSONException) {
        null
    }

    /** Before the first page. A WebView that is too old for it begins with the usual settings. */
    fun install(page: WebView, origin: String, packed: String?) {
        val script = packed?.let(::script) ?: return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        WebViewCompat.addDocumentStartJavaScript(page, script, setOf(origin))
    }
}
