package io.github.jome92.arciva.backup

import android.Manifest
import android.os.Build
import androidx.work.ExistingWorkPolicy
import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import java.io.IOException

/** Lets the interface show and change the backup of the phone. */
@CapacitorPlugin(
    name = "ArcivaBackup",
    permissions = [
        Permission(
            alias = "photos-33",
            strings = [
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.ACCESS_MEDIA_LOCATION,
            ],
        ),
        Permission(
            alias = "photos-29",
            strings = [Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.ACCESS_MEDIA_LOCATION],
        ),
        Permission(alias = "photos-26", strings = [Manifest.permission.READ_EXTERNAL_STORAGE]),
        Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS]),
    ],
)
class BackupPlugin : Plugin() {
    private val settings by lazy { BackupSettings(context) }

    @PluginMethod
    fun status(call: PluginCall) = call.resolve(status())

    /** Asks for the photos of the phone, and for a notification while they are sent. */
    @PluginMethod
    fun allow(call: PluginCall) {
        if (PhoneMedia(context).isPermitted()) return call.resolve(status())
        val alias = when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> "photos-33"
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q -> "photos-29"
            else -> "photos-26"
        }
        requestPermissionForAlias(alias, call, "afterPhotos")
    }

    @PermissionCallback
    private fun afterPhotos(call: PluginCall) {
        if (PhoneMedia(context).isPermitted() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissionForAlias("notifications", call, "afterNotifications")
        } else {
            afterNotifications(call)
        }
    }

    // The backup also works without the notification.
    @PermissionCallback
    private fun afterNotifications(call: PluginCall) = bridge.execute { call.resolve(status()) }

    @PluginMethod
    fun change(call: PluginCall) {
        call.getBoolean("mobileData")?.let { settings.mobileData = it }
        call.getArray("albums")?.let { settings.albums = it.toList<String>().toSet() }
        when (call.getBoolean("enabled")) {
            true -> {
                val origin = Server.saved(context) ?: return call.reject("No server is chosen.")
                try {
                    settings.account = ArcivaApi(origin, WebCookies(origin)) { Server.check(context, origin) }.account()
                    settings.problem = null
                } catch (error: ApiError) {
                    return call.reject(error.message)
                } catch (_: IOException) {
                    return call.reject("The server does not answer.")
                }
            }
            false -> settings.account = null
            null -> Unit
        }
        BackupSchedule.update(context)
        // What runs at the moment still has the old settings.
        BackupSchedule.run(context, policy = ExistingWorkPolicy.REPLACE)
        call.resolve(status())
    }

    @PluginMethod
    fun run(call: PluginCall) {
        BackupSchedule.run(context, tryAgain = true, policy = ExistingWorkPolicy.REPLACE)
        call.resolve(status())
    }

    private fun status(): JSObject {
        val answer = JSObject()
            .put("enabled", settings.enabled)
            .put("mobileData", settings.mobileData)
            .put("problem", settings.problem)
            .put("completedAt", settings.completedAt)
        val media = PhoneMedia(context)
        answer.put("permitted", media.isPermitted())
        // Without the permission, Android shows only what the app has copied from cards.
        if (!media.isPermitted() && settings.imports.isEmpty()) return answer

        val account = settings.account ?: settings.imports.lastOrNull()?.account
        val photos = media.photos()
        val chosen = BackupWorker.wanted(media, settings, account)
        val chosenAlbums = PhoneMedia.chosen(photos, settings.albums).mapTo(mutableSetOf(), PhonePhoto::albumId) + settings.albums.orEmpty()
        val albums = photos.groupBy(PhonePhoto::albumId).map { (id, inside) ->
            JSObject().put("id", id).put("name", inside.first().albumName)
                .put("photos", inside.size).put("chosen", id in chosenAlbums)
        }
        val entries = account?.let {
            BackupLog(BackupDatabase.of(context), "${Server.saved(context)} $it").entries()
        }.orEmpty()
        val failed = chosen.mapNotNull { photo ->
            entries[photo.key]
                ?.takeIf { it.state == BackupLog.FAILED && it.version == photo.version }
                ?.let { JSObject().put("name", photo.name).put("reason", it.reason) }
        }
        val waiting = BackupWorker.waiting(chosen, entries).size
        BackupWorker.progress?.let {
            answer.put("sending", JSObject().put("name", it.name).put("sent", it.sent).put("size", it.size))
        }
        return answer
            .put("albums", JSArray(albums))
            .put("photos", chosen.size)
            .put("done", chosen.size - waiting - failed.size)
            .put("failed", JSArray(failed))
            .put("running", isRunning())
    }

    private fun isRunning() = WorkManager.getInstance(context)
        .getWorkInfosForUniqueWork(BackupSchedule.RUN).get()
        .any { it.state == WorkInfo.State.RUNNING }
}
