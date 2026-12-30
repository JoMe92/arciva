package io.github.jome92.arciva.library

import android.content.Context
import android.os.Build
import android.os.Process
import android.os.SystemClock
import android.util.Log
import androidx.annotation.VisibleForTesting
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.KnownFile
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.UnreadableFile
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.backup.BackupRules
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.Checksum
import io.github.jome92.arciva.backup.GalleryState
import io.github.jome92.arciva.backup.Known
import io.github.jome92.arciva.backup.PhoneMedia
import io.github.jome92.arciva.backup.PhonePhoto
import io.github.jome92.arciva.backup.Rule
import io.github.jome92.arciva.backup.RuleOwners
import io.github.jome92.arciva.forLog
import io.github.jome92.arciva.offline.Offline
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors

/** The photos, projects and changes that this phone knows itself, together with its gallery. */
class Library(private val context: Context, val store: LibraryStore = LibraryStore(LibraryDatabase.of(context))) {
    private val media = PhoneMedia(context)

    /** Whose library the interface shows. Null if there is a server and nobody is logged in. */
    fun scope(): String? = scopeOf(Offline.owner?.account)

    /** Empty without a server. */
    fun scopeOf(account: String?): String? {
        // A background transfer that is winding down must never write to the other library.
        val origin = Server.saved(context) ?: return if (account == null || account == RuleOwners.PHONE) "" else null
        if (account == null || account == RuleOwners.PHONE) return null
        val key = Server.key(context) ?: return "$origin $account"
        val scope = "$key $account"
        // Before its last update, the server had no key.
        if (moved.add(scope)) store.moveScope("$origin $account", scope)
        return scope
    }

    class Refreshed(val added: Int, val gone: Int, val back: Int, val replaced: Int, /** Files that have to be read first. */ val left: Int, /** Not only changed files were looked at. */ val whole: Boolean = true, /** Rows are other than before. */ val written: Boolean = false)

    /**
     * Compares the rows with the gallery. Files are only read if a photo is looked for by its
     * checksum, and no longer than `limitMs`. The next call goes on with the rest.
     */
    fun refresh(scope: String, account: String?, limitMs: Long = READ_MS): Refreshed = refresh(scope, account, limitMs, emptySet())

    @VisibleForTesting
    fun look(scope: String, account: String?, wanted: Set<Spot>) = refresh(scope, account, READ_MS, wanted)

    /** `wanted` get a row whatever their album is, because the user has asked for them. */
    private fun refresh(scope: String, account: String?, limitMs: Long, wanted: Set<Spot>): Refreshed = synchronized(REFRESHING) {
        val before = GalleryState.of(context)
        val rules = rules(scope, account)
        val end = SystemClock.elapsedRealtime() + limitMs
        try {
            val seen = seenState(scope, account, before, rules)
            val last = store.fact(scope, SEEN)?.split('\n', limit = 2)
            val since = last?.takeIf { before.generation != null && it.getOrNull(1) == seen }?.get(0)?.toLongOrNull()
            since?.let { refreshChanged(scope, account, rules, before, it, end, wanted) } ?: refreshAll(scope, account, rules, before, end, wanted)
        } catch (_: SecurityException) {
            Refreshed(0, 0, 0, 0, 0)
        }
    }

    /** What has to be as it was, so that only changed files can have something new for the rows. */
    private fun seenState(scope: String, account: String?, gallery: GalleryState, rules: List<Rule>) = listOf(
        gallery.version, gallery.volumes.sorted(), media.isPermitted(), PhoneMedia.mayReadPlaces(context), account, rules,
        // Rows that somebody has added, or whose files belong to another library now.
        store.countWithoutPlace(scope),
        // Libraries from before look at everything once, so that all photos get their date.
        "dates",
    ).joinToString(" ")

    /** Null if it needs a look at everything. With 50,000 photos, that takes long. */
    private fun refreshChanged(
        scope: String, account: String?, rules: List<Rule>, before: GalleryState, since: Long, end: Long, wanted: Set<Spot>,
    ): Refreshed? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || before.scanning) return null
        val changed = media.readChanged(since) ?: return null
        if (changed.size > MANY || wanted.size > MANY) return null
        // They can be older than the last look, in an album without a rule.
        val asked = if (wanted.isEmpty()) emptyList() else media.read(wanted.map(Spot::mediaId)) ?: return null
        val there = media.ids() ?: return null
        val missing = store.mediaIds(scope, before.volumes).filter { it !in there }
        if (missing.size > MANY) return null
        // Another file of any album may be the same photo, but only one of the same size.
        val alike = if (missing.isEmpty()) emptyList() else media.readSizes(store.sizesAt(scope, missing)) ?: return null
        val news = (changed + asked + alike).distinctBy(PhonePhoto::spot)
        val ids = news.mapTo(HashSet(missing)) { it.spot.mediaId }
        val rows = store.rowsAbout(scope, ids, itemsOf(news, rules, account).mapNotNullTo(HashSet(), GalleryItem::sha256))
        // Other files of the same photos, which are as they were.
        val others = rows.places.map { it.spot.mediaId }.filter { it !in ids && it in there }.distinct()
        val known = if (others.isEmpty()) emptyList() else media.read(others) ?: return null
        return follow(scope, account, rules, news + known, before, GalleryState.of(context), end, rows, wanted)
    }

    private fun refreshAll(scope: String, account: String?, rules: List<Rule>, before: GalleryState, end: Long, wanted: Set<Spot>): Refreshed {
        val photos = media.photosIfKnown() ?: return Refreshed(0, 0, 0, 0, 0)
        return follow(scope, account, rules, photos, before, GalleryState.of(context), end, wanted = wanted)!!
    }

    /**
     * `about` are all rows that the photos can say something about, if these are not all photos.
     * Null if somebody has changed rows meanwhile, as others may belong to the photos now.
     */
    private fun follow(
        scope: String, account: String?, rules: List<Rule>, photos: List<PhonePhoto>, before: GalleryState, after: GalleryState, end: Long,
        about: LibraryStore.Rows? = null, wanted: Set<Spot> = emptySet(),
    ): Refreshed? {
        val known = store.fact(scope, VERSION)
        val stable = !before.scanning && !after.scanning && before.version == after.version && (known == null || known == after.version)
        val view = GalleryView(media.isPermitted(), stable, before.volumes intersect after.volumes)
        val items = itemsOf(photos, rules, account, wanted)
        val files = photos.associateBy(PhonePhoto::key)
        val checksums = HashMap<String, String>()
        val mayRead = PhoneMedia.mayReadPlaces(context)
        fun compare(now: LibraryStore.Rows) =
            GalleryCompare(items, now.photos, now.places, view, checksums, now.others, LibraryStore::newId).plan()

        var plan: GalleryPlan
        var renamed: List<Renamed>?
        var attempts = 0
        while (true) {
            val now = about ?: store.rows(scope)
            plan = compare(now)
            if (mayRead && plan.unread.isNotEmpty() && SystemClock.elapsedRealtime() < end) {
                // Each file that was read can lead to others.
                for (item in plan.unread) {
                    checksums[item.key] = read(files.getValue(item.key)).orEmpty()
                    if (SystemClock.elapsedRealtime() >= end) break
                }
                continue
            }
            renamed = store.write(scope, now, plan)
            if (renamed != null) break
            if (about != null) return null
            if (++attempts == ATTEMPTS) {
                val written = store.update(scope, ::compare)
                plan = written.first
                renamed = written.second
                break
            }
        }
        if (!after.scanning && known != after.version) store.keepFact(scope, VERSION, after.version)
        val generation = before.generation
        if (generation != null && stable && view.complete && before.volumes == after.volumes && plan.unread.isEmpty()) {
            store.keepFact(scope, SEEN, "$generation\n${seenState(scope, account, after, rules)}")
        }
        LibraryEvents.renamed(renamed.orEmpty())
        if (!plan.isEmpty) LibraryEvents.changed()
        readDatesSoon(scope)
        return Refreshed(plan.added, plan.gone, plan.back, plan.replaced, plan.unread.size, whole = about == null, written = !plan.isEmpty)
    }

    /** Nobody waits for this. If the app ends before, the next look at the gallery goes on. */
    private fun readDatesSoon(scope: String) {
        if (!reading.add(scope)) return
        DATES.execute {
            try {
                Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
                readDates(scope)
            } catch (error: SecurityException) {
                // Somebody has just taken the permission away.
                Log.i("Arciva", "The dates of photos cannot be read now", error.forLog())
            } catch (error: RuntimeException) {
                // It would end the app, and again after each start. Its text can name a file.
                Log.w("Arciva", "The dates of photos could not be read or kept: ${error.javaClass.name}")
            } finally {
                reading.remove(scope)
            }
        }
    }

    /** Reads the dates that Android does not know, each file once. */
    @VisibleForTesting
    fun readDates(scope: String, dateOf: (PhonePhoto) -> Long? = PhonePhoto::cameraDate) {
        val tried = HashSet<PlaceRow>()
        var told = SystemClock.elapsedRealtime()
        var changed = false
        while (true) {
            // Others can have come while these were read.
            val places = store.undated(scope).filter(tried::add).ifEmpty { break }
            for (some in places.chunked(DATES_AT_ONCE)) {
                val files = media.read(some.map { it.spot.mediaId })?.associateBy { it.spot to it.version } ?: return
                val dates = HashMap<PlaceRow, Long?>()
                for (place in some) {
                    val file = files[place.spot to place.version] ?: continue
                    try {
                        dates[place] = dateOf(file)
                    } catch (error: SecurityException) {
                        // Without any permission, this is the end. A single file waits for the next look.
                        if (!media.mayReadSome()) throw error
                    } catch (_: IOException) {
                        dates[place] = null
                    } catch (error: RuntimeException) {
                        // A broken file has no date. If it stayed unread, it would come again each time.
                        Log.i("Arciva", "The date in a file cannot be read: ${error.javaClass.name}")
                        dates[place] = null
                    }
                }
                // Between two looks at the gallery, which would have to begin again otherwise.
                if (synchronized(REFRESHING) { store.keepDates(scope, dates) }) changed = true
                if (changed && SystemClock.elapsedRealtime() - told > TELL_MS) {
                    LibraryEvents.changed()
                    told = SystemClock.elapsedRealtime()
                    changed = false
                }
            }
        }
        if (changed) LibraryEvents.changed()
    }

    /**
     * Asks the server about photos that count as only on this phone, although the backup knows
     * their files. It can be done with a file before the gallery is read and the photo has a row,
     * and it does not look at that file again, so the photo would be shown twice for ever.
     *
     * The checksum is only written together with the answer. On its own, it would tell the backup
     * that the server has lost the file.
     */
    fun settle(scope: String, log: BackupLog, check: (List<String>) -> Map<String, KnownFile>) {
        val unsent = store.unsent(scope)
        if (unsent.isEmpty()) return
        val known = HashMap<Pair<Long, String>, Known>()
        // Files that somebody has picked have no number of the gallery.
        for ((file, about) in log.known()) file.substringAfterLast('/').toLongOrNull()?.let { known[it to about.version] = about }
        val late = HashMap<String, String>()
        val done = HashSet<String>()
        for (file in unsent) {
            val about = known[file.mediaId to file.version] ?: continue
            val sha256 = file.sha256 ?: about.sha256 ?: continue
            if (file.sha256 == null || about.done) late[file.photo] = sha256
            if (about.done) done += file.photo
        }
        for (some in late.entries.chunked(ASKED_AT_ONCE)) {
            val states = check(some.map { it.value }.distinct())
            val said = some.mapNotNull { (photo, sha256) ->
                // An upload may have ended since the question. The backup says itself what came of it.
                states[sha256]?.takeUnless { it.state == ArcivaApi.NEW && photo !in done }?.let { BackupLibrary.said(photo, it, sha256) }
            }
            LibraryEvents.renamed(store.follow(scope, said) ?: continue)
            LibraryEvents.changed()
        }
    }

    /** The rules of this library. Others wait until the user confirms them for this account. */
    private fun rules(scope: String, account: String?): List<Rule> {
        val settings = BackupSettings(context)
        return when {
            scope.isEmpty() ->
                settings.rulesFor(RuleOwners.PHONE) + settings.copiesOfPhone.map(BackupRules::ofCopies)
            settings.account == account -> settings.rules
            else -> emptyList()
        }
    }

    private fun itemsOf(photos: List<PhonePhoto>, rules: List<Rule>, account: String?, wanted: Set<Spot> = emptySet()): List<GalleryItem> {
        val origin = Server.saved(context)
        val sent = if (origin == null || account == null) emptyMap() else BackupLog.of(context, origin, account).run {
            if (photos.size > MANY) known() else known(photos.map(PhonePhoto::key))
        }
        // Each of them was chosen by the user, whatever its album is.
        val areSelected = origin == null && media.isPartlyPermitted()
        val kinds = HashMap<Pair<String?, String>, String?>()
        return photos.map { photo ->
            val known = sent[photo.key]?.takeIf { it.version == photo.version }
            GalleryItem(
                photo.key, photo.spot, photo.folder, photo.name, photo.type, photo.size, photo.version, photo.taken,
                photo.added, photo.width, photo.height, photo.albumId,
                GalleryKind.of(photo.name) ?: kinds.getOrPut(photo.folder to photo.albumName) { GalleryKind.of(photo.folder, photo.albumName) },
                (BackupRules.of(rules, photo.albumId, photo.isCamera, photo.folder)?.takeUnless { it.leavesOut(photo.added) } ?: rules.firstOrNull()?.takeIf { areSelected || photo.spot in wanted })?.id,
                known?.sha256, known?.assetId, photo.isDated,
            )
        }
    }

    /** The user has asked for these files of the gallery. Returns their photos, without those that are not there. */
    fun add(scope: String, account: String?, files: Set<Spot>): Map<Spot, String> {
        look(scope, account, files)
        return files.mapNotNull { spot -> store.photoAt(scope, spot)?.let { spot to it } }.toMap()
    }

    /** The photos that the user has removed from Arciva and that are in the gallery now. */
    fun removedInGallery(scope: String): Set<String> {
        val places = store.removedPlaces(scope)
        val there = media.read(places.map { it.second.mediaId }.distinct()).orEmpty().mapTo(HashSet(), PhonePhoto::spot)
        return places.filter { it.second in there }.mapTo(LinkedHashSet()) { it.first }
    }

    /**
     * If the file of the library broke, the one without a server knows only after a look at the
     * gallery what the user has removed. An account that takes it over has to hear of that before.
     */
    fun findLost() {
        if (store.hasLost(RuleOwners.PHONE)) refresh(RuleOwners.PHONE, null)
    }

    /** Null if the file cannot be read, or was changed while it was read. */
    private fun read(photo: PhonePhoto): String? = try {
        val sha256 = Checksum.of(photo).sha256
        sha256.takeIf { media.read(listOf(photo.spot.mediaId))?.singleOrNull()?.version == photo.version }
    } catch (_: UnreadableFile) {
        null
    }

    /** Reads the files of these photos. Those that cannot be read, or have another content now, are left out. */
    fun checksum(scope: String, ids: List<String>): Map<String, String> {
        val answer = mutableMapOf<String, String>()
        val now = HashMap<String, String>()
        for (id in ids.distinct()) {
            // It may have become one with a photo before it.
            val photo = store.photo(scope, now[id] ?: id) ?: continue
            val sha256 = photo.sha256 ?: run {
                if (!PhoneMedia.mayReadPlaces(context)) throw Refused("Android does not let the app read the original photos.")
                val places = store.placesOf(scope, photo.id)
                val file = media.read(places.map { it.spot.mediaId }).orEmpty()
                    .firstOrNull { file -> places.any { it.spot == file.spot && it.version == file.version } }
                file?.let(::read)?.also { sha256 ->
                    val renamed = store.keepChecksum(scope, photo.id, sha256)
                    for ((from, to) in renamed) {
                        now.entries.filter { it.value == from }.forEach { it.setValue(to) }
                        now[from] = to
                    }
                    LibraryEvents.renamed(renamed)
                    LibraryEvents.changed()
                }
            }
            if (sha256 != null) answer[id] = sha256
        }
        return answer
    }

    companion object {
        /** Facts of the app itself, beside those of the interface. */
        private const val VERSION = "app.mediaVersion"
        /** Up to where the gallery was compared, and under which conditions. */
        private const val SEEN = "app.gallerySeen"

        /** With more changed files, reading all of them is not slower. */
        private const val MANY = 2_000
        private const val ASKED_AT_ONCE = 1_000
        private const val DATES_AT_ONCE = 100
        private const val TELL_MS = 10_000L
        private const val ATTEMPTS = 3
        private const val READ_MS = 20_000L
        private val REFRESHING = Any()
        private val DATES = Executors.newSingleThreadExecutor()
        private val reading: MutableSet<String> = ConcurrentHashMap.newKeySet()
        private val moved: MutableSet<String> = ConcurrentHashMap.newKeySet()
    }
}

/** Tells the interface what the app has changed, also from the background. */
object LibraryEvents {
    interface Listener {
        fun renamed(photo: Renamed)
        fun changed()
    }

    val listeners = CopyOnWriteArraySet<Listener>()

    fun renamed(photos: List<Renamed>) = photos.forEach { photo -> listeners.forEach { it.renamed(photo) } }

    fun changed() = listeners.forEach(Listener::changed)
}
