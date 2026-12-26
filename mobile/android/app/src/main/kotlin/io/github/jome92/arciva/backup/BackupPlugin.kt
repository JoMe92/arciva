package io.github.jome92.arciva.backup

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import androidx.activity.result.ActivityResult
import androidx.work.ExistingWorkPolicy
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.WebCookies
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.text
import java.io.IOException
import java.util.UUID
import org.json.JSONObject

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

    /** As before there were rules: it changes the first one. */
    @PluginMethod
    fun change(call: PluginCall) = answer(call) {
        val mobileData = call.getBoolean("mobileData")
        val albums = call.getArray("albums")?.toList<String>()?.toSet()
        val enabled = call.getBoolean("enabled")
        val account = viewer ?: throw Refused("Nobody is logged in.")
        val rules = settings.rulesFor(account)
        if (mobileData != null || albums != null || (enabled == true && rules.isEmpty())) {
            val first = rules.firstOrNull() ?: Rule(BackupRules.FIRST, null, null, null, mobileData = false, from = null)
            val changed = first.copy(albums = albums ?: first.albums, mobileData = mobileData ?: first.mobileData)
            save(account, rules, changed)
        }
        when (enabled) {
            true -> connect()
            // Nobody turns off the backup of somebody else.
            false -> if (settings.account == account) settings.disconnect()
            null -> Unit
        }
    }

    @PluginMethod
    fun saveRule(call: PluginCall) = answer(call) {
        val given = call.data
        val account = viewer ?: throw Refused("Nobody is logged in.")
        val id = given.text("id")
        // A new rule begins a list of its own. The albums on offer only count once they are chosen.
        val rules = if (id != null || settings.hasRules(account)) settings.rulesFor(account) else emptyList()
        val old = id?.let { rules.firstOrNull { it.id == id } ?: throw Refused("This rule is not there any more.") }
        val project = given.text("project")
        // It becomes part of an address.
        if (project != null && !PROJECT.matches(project)) throw Refused("Unknown project")
        val rule = Rule(
            old?.id ?: UUID.randomUUID().toString(),
            call.getArray("albums")?.toList<String>()?.toSet() ?: old?.albums,
            project,
            given.text("title"),
            call.getBoolean("mobileData") ?: false,
            // Capacitor itself only knows small numbers and large ones, and refuses the other kind.
            (given.opt("from") as? Number)?.toLong(),
        )
        // Rules that wait for a confirmation do not start because of another one.
        // Without a server, the rules say which albums are in the library of the phone.
        if (rules.isEmpty() && Server.saved(context) != null) connect(rules)
        if (project != null && project != old?.project) {
            val log = log(account)
            log.forgetGone(project)
            // If the user deletes it before the first run, it must not be created again.
            if (call.getBoolean("projectExists") == true) log.keepMade(project)
        }
        save(account, rules, rule)
    }

    @PluginMethod
    fun removeRule(call: PluginCall) = answer(call) {
        val account = viewer ?: throw Refused("Nobody is logged in.")
        val left = settings.rulesFor(account).filterNot { it.id == call.getString("id") }
        settings.save(account, left)
        if (left.isEmpty()) settings.disconnect()
    }

    /** The rules were made for another server or account. */
    @PluginMethod
    fun confirmRules(call: PluginCall) = answer(call) { connect() }

    private class Refused(message: String) : Exception(message)

    /** What runs at the moment still has the old settings, so it starts again. */
    private fun answer(call: PluginCall, change: () -> Unit) {
        try {
            change()
        } catch (error: Refused) {
            return call.reject(error.message)
        } catch (error: ApiError) {
            return call.reject(error.message)
        } catch (_: IOException) {
            return call.reject("The server does not answer.")
        }
        BackupSchedule.update(context)
        BackupSchedule.run(context, ExistingWorkPolicy.REPLACE)
        call.resolve(status())
    }

    /** Who uses the app now. Everything that the interface hears is for this account only. */
    private val viewer get() = if (Server.saved(context) == null) RuleOwners.PHONE else Offline.owner?.account

    private fun save(account: String, rules: List<Rule>, rule: Rule) {
        val media = PhoneMedia(context)
        val photos = if (media.isPermitted()) media.photos() else emptyList()
        settings.save(account, BackupRules.save(rules, rule, albumsOfCamera(photos)))
    }

    private fun albumsOfCamera(photos: List<PhonePhoto>) =
        photos.filter(PhonePhoto::isCamera).mapTo(mutableSetOf(), PhonePhoto::albumId)

    /** The photos go to whoever is logged in now. */
    private fun connect(rules: List<Rule>? = null) {
        val origin = Server.saved(context) ?: throw Refused("No server is chosen.")
        val account = try {
            ArcivaApi(origin, WebCookies(origin)) { Server.check(context, origin) }.account()
        } catch (error: ApiError) {
            throw error
        } catch (error: IOException) {
            // Without a connection, the phone still knows it. Each run asks the server again.
            Offline.owner?.account ?: throw error
        }
        settings.connect(account, rules ?: settings.rulesFor(account))
    }

    private fun log(account: String) = BackupLog.of(context, Server.saved(context), account)

    /** Tries files again that failed. With a rule, it is the first backup that the user waits for. */
    @PluginMethod
    fun run(call: PluginCall) {
        val account = viewer
        account?.let { log(it).forgetFailures() }
        BackupSchedule.run(context, ExistingWorkPolicy.REPLACE)
        val rule = settings.rules.firstOrNull { it.id == call.getString("rule") }
        if (rule != null && account == settings.account && PhoneMedia(context).isPermitted()) {
            BackupTransfer.start(context, rule, waitingBytes(rule))
        }
        call.resolve(status())
    }

    private fun waitingBytes(rule: Rule): Long {
        val account = settings.account ?: return 0
        val log = log(account)
        val files = BackupFiles(context, settings)
        val queue = files.queue(files.photos(), settings.rules, Server.saved(context), account)
        return BackupCount.of(queue.files.filter { it.rule == rule.id }, log.entries(), log).waitingBytes
    }

    /** Files that the user picks wait in the queue of the backup, so the app can be closed. */
    @PluginMethod
    fun pick(call: PluginCall) {
        if (call.getString("project")?.let(PROJECT::matches) == false) return call.reject("Unknown project")
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/*", "video/*"))
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        try {
            startActivityForResult(call, intent, "picked")
        } catch (_: ActivityNotFoundException) {
            call.reject("No app of this phone can open it.")
        }
    }

    @ActivityCallback
    private fun picked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val data = result.data?.takeIf { result.resultCode == Activity.RESULT_OK }
        val clip = data?.clipData
        val uris = if (clip != null) (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri } else listOfNotNull(data?.data)
        if (uris.isEmpty()) return call.resolve(JSObject().put("files", 0))
        // Some files have to be copied, and this is the thread of the interface.
        bridge.execute {
            // Whoever is logged in now, also if the backup is off or belongs to somebody else.
            val account = Offline.owner?.account ?: return@execute call.reject("Nobody is logged in.")
            val choice = Rule(
                "", emptySet(), call.getString("project"), call.getString("title"),
                call.getBoolean("mobileData") ?: false, from = null,
            )
            val files = PickedFiles(context).keep(uris, "${Server.saved(context)} $account", choice)
            BackupSchedule.update(context)
            // One that is about to end may not see them any more.
            BackupSchedule.run(context, ExistingWorkPolicy.APPEND_OR_REPLACE)
            call.resolve(JSObject().put("files", files))
        }
    }

    private fun status(): JSObject {
        val account = viewer
        val rules = account?.let(settings::rulesFor).orEmpty()
        // The last state may be about the backup of somebody else.
        val isOwner = account != null && settings.isOwner(account)
        val enabled = isOwner && settings.enabled
        val answer = JSObject()
            .put("enabled", enabled)
            // Whose rules these are. Null until this account has turned the backup on.
            .put("account", if (enabled) account else JSONObject.NULL)
            .put("othersBackup", !enabled && settings.enabled)
            .put("mobileData", rules.any(Rule::mobileData))
            .put("problem", if (isOwner) settings.problem else null)
            .put("completedAt", if (isOwner) settings.completedAt else 0)
        val files = BackupFiles(context, settings)
        val permitted = files.media.isPermitted()
        answer.put("permitted", permitted)

        val origin = Server.saved(context)
        val log = log(account.orEmpty())
        val entries = if (account == null) emptyMap() else log.entries()
        val photos = files.photos()
        val queue = files.queue(photos, if (permitted) rules else emptyList(), origin, account)
        val conditions = Conditions(enabled, permitted, if (isOwner) settings.problem else null, networkOf(context))
        val ofRule = queue.files.groupBy(Queued::rule)
        val camera = albumsOfCamera(photos)
        answer.put(
            "rules",
            JSArray(
                rules.map { rule ->
                    val count = BackupCount.of(ofRule[rule.id].orEmpty(), entries, log)
                    JSObject().put("id", rule.id).put("albums", JSArray(rule.albums ?: camera))
                        .put("mobileData", rule.mobileData)
                        .put("project", rule.project ?: JSONObject.NULL).put("title", rule.title ?: JSONObject.NULL)
                        .put("from", rule.from ?: JSONObject.NULL)
                        .put("photos", count.photos).put("done", count.done)
                        .put("waiting", count.waiting).put("waitingBytes", count.waitingBytes)
                        .put("failed", failures(count.failed)).put("leftOut", queue.leftOut[rule.id] ?: 0)
                        .put("lastAt", count.lastAt)
                        .put("waitsFor", conditions.waitsFor(rule.mobileData, count.waiting) ?: JSONObject.NULL)
                        .put("projectGone", rule.project?.let(log::isGone) ?: false)
                },
            ),
        )
        // Without the permission, Android shows only what the app has copied from cards.
        if (!permitted && queue.files.isEmpty()) return answer

        val albums = photos.groupBy(PhonePhoto::albumId).map { (id, inside) ->
            val rule = BackupRules.of(rules, id, inside.first().isCamera)
            JSObject().put("id", id).put("name", inside.first().albumName).put("photos", inside.size)
                // Without rules, it is the proposal for the first one.
                .put("chosen", rule != null || (rules.isEmpty() && inside.first().isCamera))
                .put("rule", rule?.id)
        }
        val all = BackupCount.of(queue.files, entries, log)
        val progress = BackupWork.progress?.takeIf { it.account == account }
        progress?.let {
            answer.put("sending", JSObject().put("name", it.name).put("sent", it.sent).put("size", it.size))
        }
        // The server says its limit only with a file that is too large.
        val limit = all.tooLarge.firstNotNullOfOrNull { entries[it.key]?.reason?.let { reason -> LIMIT.find(reason) } }
        limit?.let { answer.put("limitBytes", it.groupValues[1].toLong() * 1024 * 1024) }
        return answer
            .put("albums", JSArray(albums))
            .put("photos", all.photos)
            .put("done", all.done)
            .put("failed", failures(all.failed))
            .put("tooLarge", JSArray(all.tooLarge.map { JSObject().put("name", it.name).put("size", it.size) }))
            .put("uncovered", queue.uncovered)
            .put("running", BackupWork.turn.isTaken && (progress != null || enabled))
    }

    private fun failures(failed: List<Pair<SourceFile, String>>) =
        JSArray(failed.map { (file, reason) -> JSObject().put("name", file.name).put("reason", reason) })

    private companion object {
        val PROJECT = Regex("[0-9A-Za-z-]{1,36}")
        val LIMIT = Regex("larger than (\\d{1,9}) MB")
    }
}
