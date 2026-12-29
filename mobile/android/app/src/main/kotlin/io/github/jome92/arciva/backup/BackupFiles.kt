package io.github.jome92.arciva.backup

import android.content.Context
import android.database.sqlite.SQLiteException
import android.net.ConnectivityManager
import android.util.Log
import io.github.jome92.arciva.forLog
import io.github.jome92.arciva.library.Library
import io.github.jome92.arciva.library.LibraryStore

/** Nobody knows which photos the user has removed from Arciva, so none may be sent. */
class LibraryUnreadable(cause: Throwable) : RuntimeException(cause)

/** The files of this phone that the backup looks after. */
class BackupFiles(
    private val context: Context,
    private val settings: BackupSettings,
    /** Then a library that cannot be read is a [LibraryUnreadable]. For what is only shown, it is as if it said nothing. */
    private val forSending: Boolean = false,
) {
    val media = PhoneMedia(context)
    val picked = PickedFiles(context)

    /** Without the permission, Android shows only what the app has copied from cards. */
    fun photos(account: String?): List<PhonePhoto> {
        val all = if (media.isPermitted() || settings.imports.isNotEmpty()) media.photos() else return emptyList()
        val removed = removed(account)
        return if (removed.isEmpty()) all else all.filter { it.spot !in removed }
    }

    /** What the user has removed from Arciva counts for nothing here, and is never sent. */
    private fun removed(account: String?) = said(account, LibraryStore::removed).orEmpty()

    /** The user has taken photos out of projects without a server. The rules do not put them back. */
    private fun isOut(account: String?): (GalleryFile, String) -> Boolean {
        val out = said(account, LibraryStore::leftOut)
        if (out.isNullOrEmpty()) return { _, _ -> false }
        return { file, project -> file is PhonePhoto && project in out[file.spot].orEmpty() }
    }

    private fun <T> said(account: String?, question: LibraryStore.(scope: String) -> T): T? = try {
        val library = Library(context)
        library.scopeOf(account)?.let { library.store.question(it) }
    } catch (error: SQLiteException) {
        if (forSending) throw LibraryUnreadable(error)
        Log.w("Arciva", "The library cannot be used", error.forLog())
        null
    }

    /** `rules` only if they count for this account, and if all photos can be seen. */
    fun queue(photos: List<PhonePhoto>, rules: List<Rule>, origin: String?, account: String?) =
        AccountBackup.queueOf(settings, photos, rules, account, picked.waiting("$origin $account"), isOut(account))

    /** The backup as this account sees it. Null if nobody is logged in. */
    fun of(account: String?, origin: String?) = AccountBackup(
        settings, account, photos(account), media.isPermitted(),
        { picked.waiting("$origin $it") }, { BackupLog.of(context, origin, it) }, isOut(account),
    )

    /** Without a server, the interface notes it, see `leftOut.ts`. */
    fun isDeletedHere(project: String) = said(RuleOwners.PHONE) { fact(it, "deleted/$project") } != null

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
