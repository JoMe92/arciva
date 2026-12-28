package io.github.jome92.arciva.backup

import android.content.Context
import android.database.sqlite.SQLiteException
import android.net.ConnectivityManager
import android.util.Log
import io.github.jome92.arciva.library.Library

/** The files of this phone that the backup looks after. */
class BackupFiles(private val context: Context, private val settings: BackupSettings) {
    val media = PhoneMedia(context)
    val picked = PickedFiles(context)

    /** Without the permission, Android shows only what the app has copied from cards. */
    fun photos(account: String?): List<PhonePhoto> {
        val all = if (media.isPermitted() || settings.imports.isNotEmpty()) media.photos() else return emptyList()
        val removed = removed(account)
        return if (removed.isEmpty()) all else all.filter { it.spot !in removed }
    }

    /** What the user has removed from Arciva counts for nothing here, and is never sent. */
    private fun removed(account: String?) = try {
        val library = Library(context)
        library.scopeOf(account)?.let(library.store::removed).orEmpty()
    } catch (error: SQLiteException) {
        Log.w("Arciva", "The library cannot be used", error)
        emptySet()
    }

    /** `rules` only if they count for this account, and if all photos can be seen. */
    fun queue(photos: List<PhonePhoto>, rules: List<Rule>, origin: String?, account: String?) =
        AccountBackup.queueOf(settings, photos, rules, account, picked.waiting("$origin $account"))

    /** The backup as this account sees it. Null if nobody is logged in. */
    fun of(account: String?, origin: String?) = AccountBackup(
        settings, account, photos(account), media.isPermitted(),
        { picked.waiting("$origin $it") }, { BackupLog.of(context, origin, it) },
    )

    /** Which networks are needed: true stands for one that may be metered. Empty if there is nothing to do. */
    fun networks(origin: String?): Set<Boolean> = if (origin == null) emptySet() else buildSet {
        if (settings.enabled) settings.rules.mapTo(this, Rule::mobileData)
        settings.imports.filter(ImportFolder::isForServer).mapTo(this) { settings.importsMobile(it.account) }
        addAll(picked.networks(origin))
    }
}

fun networkOf(context: Context): Network {
    val connections = context.getSystemService(ConnectivityManager::class.java)
    return when {
        connections?.activeNetwork == null -> Network.NONE
        connections.isActiveNetworkMetered -> Network.METERED
        else -> Network.FREE
    }
}
