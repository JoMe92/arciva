package io.github.jome92.arciva.backup

import android.content.Context
import androidx.core.content.edit

/** What the user has chosen, and how the last run ended. */
class BackupSettings(context: Context) {
    private val stored = context.getSharedPreferences("backup", Context.MODE_PRIVATE)

    val enabled get() = account != null

    /** The account that gets the photos. Nobody else who logs in on this device does. */
    var account: String?
        get() = stored.getString("account", null)
        set(value) = stored.edit(commit = true) { putString("account", value) }

    var mobileData: Boolean
        get() = stored.getBoolean("mobile-data", false)
        set(value) = stored.edit(commit = true) { putBoolean("mobile-data", value) }

    /** IDs of the albums. Null until the user has chosen: then it is the camera. */
    var albums: Set<String>?
        get() = stored.getStringSet("albums", null)
        set(value) = stored.edit(commit = true) { putStringSet("albums", value) }

    /** Why the last run could not go on. */
    var problem: String?
        get() = stored.getString("problem", null)
        set(value) = stored.edit { putString("problem", value) }

    /** When everything was on the server, in milliseconds. */
    var completedAt: Long
        get() = stored.getLong("completed-at", 0)
        set(value) = stored.edit { putLong("completed-at", value) }
}
