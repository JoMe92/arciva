package io.github.jome92.arciva.backup

import android.content.Context
import android.net.ConnectivityManager

/** The files of this phone that the backup looks after. */
class BackupFiles(private val context: Context, private val settings: BackupSettings) {
    val media = PhoneMedia(context)
    val picked = PickedFiles(context)

    /** Without the permission, Android shows only what the app has copied from cards. */
    fun photos(): List<PhonePhoto> =
        if (media.isPermitted() || settings.imports.isNotEmpty()) media.photos() else emptyList()

    /** `rules` only if they count for this account, and if all photos can be seen. */
    fun queue(photos: List<PhonePhoto>, rules: List<Rule>, origin: String?, account: String?) = BackupQueue.of(
        photos,
        rules,
        settings.imports.filter { it.account == account },
        account != null && settings.importsMobile(account),
        picked.waiting("$origin $account"),
    )

    /** Which networks are needed: true stands for one that may be metered. Empty if there is nothing to do. */
    fun networks(origin: String?): Set<Boolean> = buildSet {
        if (settings.enabled) settings.rules.mapTo(this, Rule::mobileData)
        settings.imports.mapTo(this) { settings.importsMobile(it.account) }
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
