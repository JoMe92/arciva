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
import io.github.jome92.arciva.data.PhoneData
import io.github.jome92.arciva.offline.Offline
import io.github.jome92.arciva.number
import io.github.jome92.arciva.pageThread
import io.github.jome92.arciva.text
import io.github.jome92.arciva.whileOpen
import java.io.IOException
import java.util.UUID
import org.json.JSONObject

/** Lets the interface show and change the backup of the phone. */
@CapacitorPlugin(
    name = "ArcivaBackup",
    permissions = [
        Permission(
            alias = "photos-34",
            strings = [
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED,
                Manifest.permission.ACCESS_MEDIA_LOCATION,
            ],
        ),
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

    // It takes seconds with a large gallery and is asked for again and again. All plugins share
    // one thread, so a change of the user would wait for it there.
    private val states = pageThread()

    @PluginMethod
    fun status(call: PluginCall) = states.execute {
        try {
            call.resolve(status())
        } catch (error: RuntimeException) {
            call.reject("The state of the backup cannot be read.", error)
        }
    }

    override fun handleOnDestroy() = states.shutdown()

    /**
     * Asks for the photos of the phone, and for a notification while they are sent. With `brief`,
     * the answer is only whether the user agreed.
     */
    @PluginMethod
    fun allow(call: PluginCall) {
        if (PhoneMedia(context).isPermitted()) return allowed(call)
        val alias = when {
            // Without a server, a selection is enough. The backup needs all photos.
            isAlone && Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> "photos-34"
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> "photos-33"
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q -> "photos-29"
            else -> "photos-26"
        }
        whileOpen { requestPermissionForAlias(alias, call, "afterPhotos") }
    }

    @PermissionCallback
    private fun afterPhotos(call: PluginCall) {
        if (!isAlone && PhoneMedia(context).isPermitted() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            whileOpen { requestPermissionForAlias("notifications", call, "afterNotifications") }
        } else {
            afterNotifications(call)
        }
    }

    // The backup also works without the notification.
    @PermissionCallback
    private fun afterNotifications(call: PluginCall) = bridge.execute { allowed(call) }

    private fun allowed(call: PluginCall) = call.resolve(
        if (call.getBoolean("brief") == true) JSObject().put("permitted", PhoneMedia(context).isPermitted()) else status(),
    )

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
            settings.save(account, withRule(rules, changed))
        }
        when (enabled) {
            true -> settings.connect(whoIsThere())
            false -> settings.disconnect(account)
            null -> Unit
        }
    }

    /** Answers with the ID only. The new state takes seconds with a large gallery. */
    @PluginMethod
    fun saveRule(call: PluginCall) {
        val id = call.data.text("id")
        val saved = id ?: UUID.randomUUID().toString()
        answer(call, { JSObject().put("id", saved) }) { saveRule(call, id, saved) }
    }

    private fun saveRule(call: PluginCall, id: String?, savedId: String) {
        val given = call.data
        val account = viewer ?: throw Refused("Nobody is logged in.")
        // A new rule begins a list of its own. The albums on offer only count once they are chosen.
        val rules = if (id == null && !isAlone && settings.isOffer(account)) emptyList() else settings.rulesFor(account)
        val old = id?.let { rules.firstOrNull { it.id == id } ?: throw Refused("This rule is not there any more.") }
        val project = given.text("project")
        // It becomes part of an address.
        if (project != null && !PROJECT.matches(project)) throw Refused("Unknown project")
        val rule = Rule(
            savedId,
            call.getArray("albums")?.toList<String>()?.toSet() ?: old?.albums,
            project,
            given.text("title"),
            call.getBoolean("mobileData") ?: false,
            given.number("from"),
        )
        // Rules that wait for a confirmation do not start because of another one.
        // Without a server, the rules say which albums are in the library of the phone.
        val starts = rules.isEmpty() && Server.saved(context) != null
        // Whatever can fail comes first. Until the last line, the backup of somebody else goes on.
        val saved = withRule(rules, rule)
        if (starts && whoIsThere() != account) throw Refused("Somebody else is logged in now.")
        if (project != null && project != old?.project) {
            val log = log(account)
            log.forgetGone(project)
            // If the user deletes it before the first run, it must not be created again.
            if (call.getBoolean("projectExists") == true) log.keepMade(project)
        }
        if (starts) settings.connect(account, saved) else settings.save(account, saved)
    }

    @PluginMethod
    fun removeRule(call: PluginCall) = answer(call) {
        settings.remove(viewer ?: throw Refused("Nobody is logged in."), call.getString("id"))
    }

    /** The rules were made for another server or account. */
    @PluginMethod
    fun confirmRules(call: PluginCall) = answer(call) { settings.connect(whoIsThere()) }

    /** After the library of the phone was taken over. Nothing is sent before `confirmRules`. */
    @PluginMethod
    fun takePhoneRules(call: PluginCall) {
        val account = viewer?.takeIf { it != RuleOwners.PHONE } ?: return call.reject("Nobody is logged in.")
        val projects = call.getObject("projects") ?: return call.reject("No projects")
        val known = projects.keys().asSequence().associateWith { projects.optString(it) }
        val own = call.getString("project")?.let { it to call.getString("title") }
        if (!(known.values + listOfNotNull(own?.first)).all { PROJECT.matches(it) }) return call.reject("Unknown project")
        settings.takePhoneRules(account, known, own)
        call.resolve()
    }

    /**
     * During a logout. The library goes to the phone, and its rules as well, or with `remove`, nothing
     * of the backup of this account stays.
     */
    @PluginMethod
    fun partRules(call: PluginCall) {
        val account = viewer?.takeIf { it != RuleOwners.PHONE } ?: return call.reject("Nobody is logged in.")
        if (call.getBoolean("remove") == true) {
            settings.forget(account)
            BackupSchedule.update(context)
            log(account).forgetAll()
        } else {
            settings.givePhoneRules(account)
        }
        call.resolve()
    }

    private class Refused(message: String) : Exception(message)

    /** What runs at the moment still has the old settings, so it starts again. */
    private fun answer(call: PluginCall, reply: () -> JSObject = ::status, change: () -> Unit) {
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
        call.resolve(reply())
    }

    /** Who uses the app now. Everything that the interface hears is for this account only. */
    private val viewer get() = Offline.viewer(context)
    private val isAlone get() = Server.saved(context) == null

    private fun withRule(rules: List<Rule>, rule: Rule): List<Rule> {
        val media = PhoneMedia(context)
        return BackupRules.save(rules, rule, if (media.isPermitted()) media.cameraAlbums() else emptySet())
    }

    private fun albumsOfCamera(photos: List<PhonePhoto>) =
        photos.filter(PhonePhoto::isCamera).mapTo(mutableSetOf(), PhonePhoto::albumId)

    /** The photos go to whoever is logged in now. */
    private fun whoIsThere(): String {
        val origin = Server.saved(context) ?: throw Refused("No server is chosen.")
        return try {
            ArcivaApi(origin, WebCookies(context, origin)) { Server.check(context, origin) }.account()
        } catch (error: ApiError) {
            throw error
        } catch (error: IOException) {
            // Without a connection, the phone still knows it. Each run asks the server again.
            Offline.owner?.account ?: throw error
        }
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
            val bytes = waitingBytes(rule)
            if (bytes > 0) BackupTransfer.start(context, rule, bytes)
        }
        call.resolve(status())
    }

    private fun waitingBytes(rule: Rule): Long {
        val account = settings.account ?: return 0
        val log = log(account)
        val files = BackupFiles(context, settings)
        val queue = files.queue(files.photos(account), settings.rules, Server.saved(context), account)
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
        whileOpen {
            try {
                startActivityForResult(call, intent, "picked")
            } catch (_: ActivityNotFoundException) {
                call.reject("No app of this phone can open it.")
            }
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
        val files = BackupFiles(context, settings)
        val permitted = files.media.isPermitted()
        val backup = files.of(account, Server.saved(context))
        val seen = backup.seen
        val (rules, enabled) = seen
        val answer = JSObject()
            .put("enabled", enabled)
            // Whose rules these are. Null until this account has turned the backup on.
            .put("account", if (enabled) account else JSONObject.NULL)
            .put("othersBackup", seen.othersBackup)
            .put("offer", seen.isOffer)
            .put("mobileData", rules.any(Rule::mobileData))
            .put("problem", seen.problem)
            .put("completedAt", seen.completedAt)
            .put("permitted", permitted)

        val queue = backup.queue
        val data = PhoneData.of(context)
        val conditions = Conditions(
            enabled, permitted, seen.problem, networkOf(context), data.left(), data.isForbidden, UncheckedWifi.reason(context),
        )
        val camera = albumsOfCamera(backup.photos)
        answer.put(
            "rules",
            JSArray(
                rules.map { rule ->
                    val count = backup.of(rule)
                    JSObject().put("id", rule.id).put("albums", JSArray(rule.albums ?: camera))
                        .put("mobileData", rule.mobileData)
                        .put("project", rule.project ?: JSONObject.NULL).put("title", rule.title ?: JSONObject.NULL)
                        .put("from", rule.from ?: JSONObject.NULL)
                        .put("photos", count.photos).put("done", count.done)
                        .put("waiting", count.waiting).put("waitingBytes", count.waitingBytes)
                        .put("failed", failures(count.failed)).put("leftOut", queue.leftOut[rule.id] ?: 0)
                        .put("lastAt", count.lastAt)
                        .put("waitsFor", conditions.waitsFor(rule.mobileData, count.waiting, count.smallest) ?: JSONObject.NULL)
                        .put("projectGone", rule.project?.let { backup.isGone(it) || (isAlone && files.isDeletedHere(it)) } ?: false)
                },
            ),
        )
        if (account == RuleOwners.PHONE) {
            val copies = settings.copiesOfPhone.map(BackupRules::ofCopies).map {
                JSObject().put("id", it.id).put("project", it.project ?: JSONObject.NULL).put("title", it.title ?: JSONObject.NULL)
            }
            answer.put("copies", JSArray(copies)).put("selected", files.media.isPartlyPermitted())
        }
        // Without the permission, Android shows only what the app has copied from cards.
        if (!permitted && queue.files.isEmpty()) return answer

        val albums = backup.photos.groupBy(PhonePhoto::albumId).map { (id, inside) ->
            val rule = BackupRules.of(rules, id, inside.first().isCamera)
            JSObject().put("id", id).put("name", inside.first().albumName).put("photos", inside.size)
                // Without rules, it is the proposal for the first one.
                .put("chosen", rule != null || (rules.isEmpty() && inside.first().isCamera))
                .put("rule", rule?.id)
        }
        val all = backup.all
        val progress = BackupWork.progress?.takeIf { it.account == account }
        progress?.let {
            answer.put("sending", JSObject().put("name", it.name).put("sent", it.sent).put("size", it.size))
        }
        // The server says its limit only with a file that is too large.
        val limit = all.tooLarge.firstNotNullOfOrNull { backup.entries[it.key]?.reason?.let { reason -> LIMIT.find(reason) } }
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
