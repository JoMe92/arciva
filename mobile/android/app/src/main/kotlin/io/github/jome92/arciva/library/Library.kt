package io.github.jome92.arciva.library

import android.content.Context
import android.os.SystemClock
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.UnreadableFile
import io.github.jome92.arciva.backup.BackupLog
import io.github.jome92.arciva.backup.BackupRules
import io.github.jome92.arciva.backup.BackupSettings
import io.github.jome92.arciva.backup.Checksum
import io.github.jome92.arciva.backup.GalleryState
import io.github.jome92.arciva.backup.PhoneMedia
import io.github.jome92.arciva.backup.PhonePhoto
import io.github.jome92.arciva.backup.Rule
import io.github.jome92.arciva.offline.Offline
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArraySet

/** The photos, projects and changes that this phone knows itself, together with its gallery. */
class Library(private val context: Context) {
    val store = LibraryStore(LibraryDatabase.of(context))
    private val media = PhoneMedia(context)

    /** Whose library the interface shows. Null if there is a server and nobody is logged in. */
    fun scope(): String? = scopeOf(Offline.owner?.account)

    /** Empty without a server. */
    fun scopeOf(account: String?): String? {
        val origin = Server.saved(context) ?: return ""
        if (account == null) return null
        val key = Server.key(context) ?: return "$origin $account"
        val scope = "$key $account"
        // Before its last update, the server had no key.
        if (moved.add(scope)) store.moveScope("$origin $account", scope)
        return scope
    }

    class Refreshed(val added: Int, val gone: Int, val back: Int, val replaced: Int, /** Files that have to be read first. */ val left: Int)

    /**
     * Compares the rows with the gallery. Files are only read if a photo is looked for by its
     * checksum, and no longer than `limitMs`. The next call goes on with the rest.
     */
    fun refresh(scope: String, account: String?, limitMs: Long = READ_MS): Refreshed = synchronized(REFRESHING) {
        val before = GalleryState.of(context)
        val photos = try {
            media.read()
        } catch (_: SecurityException) {
            null
        } ?: return Refreshed(0, 0, 0, 0, 0)
        val after = GalleryState.of(context)
        val known = store.fact(scope, VERSION)
        val stable = !before.scanning && !after.scanning && before.version == after.version && (known == null || known == after.version)
        val view = GalleryView(media.isPermitted(), stable, before.volumes intersect after.volumes)

        val items = itemsOf(photos, rules(scope, account), account)
        val files = photos.associateBy(PhonePhoto::key)
        val checksums = HashMap<String, String>()
        fun compare(photos: List<PhotoRow>, places: List<PlaceRow>, others: Set<String>) =
            GalleryCompare(items, photos, places, view, checksums, others, LibraryStore::newId).plan()

        if (PhoneMedia.mayReadPlaces(context)) {
            val end = SystemClock.elapsedRealtime() + limitMs
            // Each file that was read can lead to others.
            while (true) {
                val unread = compare(store.photos(scope), store.places(scope), emptySet()).unread
                if (unread.isEmpty() || SystemClock.elapsedRealtime() >= end) break
                for (item in unread) {
                    checksums[item.key] = read(files.getValue(item.key)).orEmpty()
                    if (SystemClock.elapsedRealtime() >= end) break
                }
            }
        }
        val (plan, renamed) = store.update(scope, ::compare)
        if (!after.scanning && known != after.version) store.keepFact(scope, VERSION, after.version)
        LibraryEvents.renamed(renamed)
        if (!plan.isEmpty) LibraryEvents.changed()
        Refreshed(plan.added, plan.gone, plan.back, plan.replaced, plan.unread.size)
    }

    /** The rules of this library. Others wait until the user confirms them for this account. */
    private fun rules(scope: String, account: String?): List<Rule> {
        val settings = BackupSettings(context)
        return when {
            // The app starts with the camera, until the user chooses.
            scope.isEmpty() -> settings.rules.ifEmpty { listOf(Rule(BackupRules.FIRST, null, null, null, mobileData = false, from = null)) }
            settings.account == account -> settings.rules
            else -> emptyList()
        }
    }

    private fun itemsOf(photos: List<PhonePhoto>, rules: List<Rule>, account: String?): List<GalleryItem> {
        val origin = Server.saved(context)
        val sent = if (origin == null || account == null) emptyMap() else BackupLog.of(context, origin, account).known()
        return photos.map { photo ->
            val known = sent[photo.key]?.takeIf { it.version == photo.version }
            GalleryItem(
                photo.key, photo.spot, photo.folder, photo.name, photo.type, photo.size, photo.version, photo.taken,
                photo.added, photo.width, photo.height, photo.albumId,
                GalleryKind.of(photo.folder, photo.albumName, photo.name),
                BackupRules.of(rules, photo.albumId, photo.isCamera)?.takeUnless { it.leavesOut(photo.added) }?.id,
                known?.sha256, known?.assetId,
            )
        }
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
        private const val READ_MS = 20_000L
        private val REFRESHING = Any()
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
