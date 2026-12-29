package io.github.jome92.arciva.library

/** A photo or film as the gallery shows it now. */
class GalleryItem(
    /** Names the file on this phone, also in the log of the backup. */
    val key: String,
    val spot: Spot,
    val folder: String?,
    val name: String,
    val type: String,
    val size: Long,
    val version: String,
    val taken: Long,
    val added: Long,
    val width: Int,
    val height: Int,
    val album: String,
    val kind: String?,
    /** The rule that has its album. Without one, it gets no row. */
    val rule: String?,
    /** What the backup has found out about this version of the file. */
    val sha256: String? = null,
    /** The photo that this phone made of it on the server. */
    val assetId: String? = null,
    /** False if `taken` is only the date of the file. */
    val isDated: Boolean = true,
)

/** How much the gallery tells at the moment. */
class GalleryView(
    /** All photos are allowed. */
    val complete: Boolean,
    /** Android does not build its list anew. */
    val stable: Boolean,
    /** The drives that are there. */
    val volumes: Set<String>,
)

/** What has to change in the tables. */
class GalleryPlan(
    val newPhotos: List<PhotoRow>,
    val changedPhotos: List<PhotoRow>,
    val newPlaces: List<PlaceRow>,
    val deadPlaces: List<Spot>,
    /** Files that have to be read before anything can be said about them. */
    val unread: List<GalleryItem>,
    val added: Int,
    val gone: Int,
    val back: Int,
    val replaced: Int,
) {
    fun with(new: List<PhotoRow>, changed: List<PhotoRow>) = GalleryPlan(new, changed, newPlaces, deadPlaces, unread, added, gone, back, replaced)

    val isEmpty get() = newPhotos.isEmpty() && changedPhotos.isEmpty() && newPlaces.isEmpty() && deadPlaces.isEmpty()
}

/**
 * After a deletion: the photos of `files` that have none of their files in the gallery any more.
 * Nothing counts as gone if Android does not say what is `left`.
 */
fun photosWithoutFile(files: Map<String, Collection<Spot>>, left: Collection<Spot>?): Set<String> {
    val there = left?.toSet() ?: return emptySet()
    return files.filterValues { spots -> spots.none(there::contains) }.keys
}

/**
 * Finds the files of the rows again, and rows for new files. A file is known by its place, then
 * by name, size and time, then by its checksum. Everything is in memory: with 50,000 photos,
 * nobody can wait for a question per photo.
 */
class GalleryCompare(
    private val items: List<GalleryItem>,
    photos: List<PhotoRow>,
    private val places: List<PlaceRow>,
    private val view: GalleryView,
    /** By the key of the file. Empty if it cannot be read. */
    private val checksums: Map<String, String> = emptyMap(),
    /** IDs that rows of another server or account have. */
    private val taken: Set<String> = emptySet(),
    private val newId: () -> String,
) {
    private data class Look(val name: String, val size: Long, val taken: Long)

    /** A row whose file is not where it was. Without a place, `place` is what the photo itself says. */
    private class Lost(val photo: PhotoRow, val place: PlaceRow)

    private val rows = photos.associateByTo(LinkedHashMap(photos.size * 2), PhotoRow::id)
    private val placeAt = places.associateBy(PlaceRow::spot)
    private val placesOf = places.groupBy(PlaceRow::photo)
    private val itemAt = items.associateBy(GalleryItem::spot)

    /** As it was at the start. */
    private val original = photos.associateBy(PhotoRow::id)

    /** Which photo a file is. */
    private val photoOf = HashMap<GalleryItem, String>(items.size * 2)

    /** Rows with a file. */
    private val alive = HashSet<String>()
    private val unread = LinkedHashSet<GalleryItem>()

    /** Nothing can be said about these rows yet. */
    private val undecided = HashSet<String>()
    private val waiting = HashSet<GalleryItem>()
    private val created = HashSet<String>()
    private var added = 0
    private var replaced = 0

    /** Files that only their checksum has named. */
    private val byContent = HashSet<GalleryItem>()

    private fun settle(item: GalleryItem, photo: String) {
        photoOf[item] = photo
        alive += photo
    }

    private fun isFree(item: GalleryItem) = item !in photoOf && item !in waiting

    /** Null if the file has to be read first. */
    private fun checksum(item: GalleryItem) = item.sha256 ?: checksums[item.key]

    private fun waitFor(item: GalleryItem, photo: String) {
        unread += item
        waiting += item
        undecided += photo
    }

    fun plan(): GalleryPlan {
        findByPlace()
        findByLook()
        findByChecksum()
        findReplaced()
        addNew()
        return write()
    }

    private fun findByPlace() {
        for (item in items) {
            val place = placeAt[item.spot] ?: continue
            val photo = rows[place.photo] ?: continue
            if (photo.state != PhotoRow.OLD && place.version == item.version) settle(item, photo.id)
        }
    }

    private fun lost(): List<Lost> {
        val withPlace = HashSet<String>()
        val lost = mutableListOf<Lost>()
        for (place in places) {
            withPlace += place.photo
            val photo = rows[place.photo] ?: continue
            if (photo.state == PhotoRow.OLD || itemAt[place.spot]?.let(photoOf::get) == photo.id) continue
            lost += Lost(photo, place)
        }
        for (photo in rows.values) {
            if (photo.id in withPlace || photo.state == PhotoRow.OLD) continue
            // Older versions shared one place between libraries. A photo from another phone also has none.
            lost += Lost(photo, PlaceRow(photo.id, NOWHERE, null, photo.name, photo.size, photo.fileDate ?: photo.taken, ""))
        }
        return lost
    }

    private fun findByLook() {
        val lost = lost()
        if (lost.isEmpty()) return
        val byLook = HashMap<Look, MutableList<GalleryItem>>()
        for (item in items) if (isFree(item)) byLook.getOrPut(Look(item.name, item.size, item.taken), ::mutableListOf) += item
        for (one in lost) {
            val place = one.place
            // Only its time was changed, for example by a copy of the whole phone.
            val same = itemAt[place.spot]?.takeIf {
                isFree(it) && it.size == place.size && (it.name == place.name || it.taken == place.taken)
            }
            val found = same ?: byLook[Look(place.name, place.size, place.taken)]?.filter(::isFree)
                ?.minByOrNull { (if (it.folder == place.folder) 0 else 1) + (if (it.spot.volume == place.spot.volume) 0 else 2) }
                ?: continue
            val known = one.photo.sha256
            if (known == null || found.version == place.version) {
                settle(found, one.photo.id)
                continue
            }
            // It looks the same, but was written since then. The ID belongs to the content.
            when (checksum(found)) {
                null -> waitFor(found, one.photo.id)
                known -> settle(found, one.photo.id)
                else -> Unit
            }
        }
    }

    private fun findByChecksum() {
        val known = HashMap<String, PhotoRow>()
        for (photo in rows.values) {
            val sha256 = photo.sha256 ?: continue
            val other = known[sha256]
            if (other == null || other.state == PhotoRow.OLD) known[sha256] = photo
        }
        if (known.isEmpty()) return
        // A file is only read if a photo without a file has the same size.
        val wanted = rows.values
            .filter { it.sha256 != null && it.id !in alive && it.state != PhotoRow.OLD }
            .groupBy(PhotoRow::size)
        for (item in items) {
            if (!isFree(item)) continue
            val sha256 = checksum(item)
            val photo = sha256?.let(known::get)
            when {
                photo != null -> {
                    settle(item, photo.id)
                    byContent += item
                }
                sha256 == null -> wanted[item.size]?.filter { it.id !in alive }?.forEach { waitFor(item, it.id) }
            }
        }
    }

    /** The file at the same place has another content now. */
    private fun findReplaced() {
        for (place in places) {
            val item = itemAt[place.spot] ?: continue
            val photo = rows[place.photo] ?: continue
            if (photo.state == PhotoRow.OLD || photo.id in created || !(isFree(item) || item in byContent)) continue
            // Another photo that got the ID of a deleted one.
            if (photoOf[item] == photo.id || (item.name != place.name && item.taken != place.taken)) continue
            if (!view.stable) {
                // Android may be giving new IDs to all photos.
                if (isFree(item)) waiting += item
                continue
            }
            val next = photoOf[item] ?: add(item)
            // It has another file, or may have one.
            if (photo.id in alive || photo.id in undecided || isOnAbsentDrive(photo)) {
                if (next in created) added++
                continue
            }
            rows[photo.id] = photo.copy(state = PhotoRow.OLD, replacedBy = next)
            replaced++
        }
    }

    private fun addNew() {
        val known = HashMap<String, String>()
        for (item in items) {
            if (item.rule == null || !isFree(item)) continue
            val sha256 = checksum(item)?.ifEmpty { null }
            // The same photo in two albums.
            val same = sha256?.let(known::get)
            if (same != null) {
                settle(item, same)
                continue
            }
            val id = add(item)
            if (id in created) added++
            if (sha256 != null) known[sha256] = id
        }
    }

    private fun add(item: GalleryItem): String {
        val there = item.assetId?.let(rows::get)
        if (there != null && there.state != PhotoRow.OLD) {
            settle(item, there.id)
            return there.id
        }
        val id = item.assetId?.takeUnless { it in rows || it in taken } ?: newId()
        rows[id] = PhotoRow(
            id, PhotoRow.HERE, item.name, item.type, item.size, item.width, item.height, item.taken, item.added,
            item.album, item.kind, item.rule, checksum(item)?.ifEmpty { null }, onServer = id == item.assetId,
        )
        created += id
        settle(item, id)
        return id
    }

    private fun write(): GalleryPlan {
        val best = HashMap<String, GalleryItem>()
        for (item in items) {
            val photo = photoOf[item] ?: continue
            // With several files, one of a rule counts.
            val other = best[photo]
            if (other == null || (other.rule == null && item.rule != null)) best[photo] = item
        }
        var gone = 0
        var back = 0
        val changed = mutableListOf<PhotoRow>()
        for (photo in rows.values) {
            if (photo.id in created) continue
            val item = best[photo.id]
            val now = when {
                item != null -> photo.seenAs(item)
                // One that was removed stays so, also if its file is restored from the trash of the phone.
                photo.state == PhotoRow.HERE && mayBeGone(photo) -> photo.copy(state = PhotoRow.GONE)
                else -> photo
            }
            if (now.state == PhotoRow.GONE && photo.state != PhotoRow.GONE) gone++
            if (now.state == PhotoRow.HERE && photo.state == PhotoRow.GONE) back++
            if (now != original[photo.id]) changed += now
        }

        val newPlaces = photoOf.mapNotNull { (item, photo) ->
            PlaceRow(photo, item.spot, item.folder, item.name, item.size, item.taken, item.version, if (item.isDated) null else keepsDate(item))
                .takeIf { it != placeAt[item.spot] }
        }
        val dead = if (!view.complete || !view.stable) {
            emptyList()
        } else {
            // A photo that is gone keeps its place, which helps to find it if it comes back.
            places.filter { it.photo in alive && it.spot !in itemAt && it.spot.volume in view.volumes }.map(PlaceRow::spot)
        }
        val new = created.mapNotNull(rows::get)
        return GalleryPlan(new, changed, newPlaces, dead, unread.toList(), added, gone, back, replaced)
    }

    /** Android names no date, and the one in this file was read, if there is one. */
    private fun keepsDate(item: GalleryItem) =
        !item.isDated && placeAt[item.spot]?.run { version == item.version && isRead == true } == true

    private fun mayBeGone(photo: PhotoRow) =
        view.complete && view.stable && photo.id !in undecided && !isOnAbsentDrive(photo)

    private fun isOnAbsentDrive(photo: PhotoRow) = placesOf[photo.id].orEmpty().any { it.spot.volume !in view.volumes }

    private fun PhotoRow.seenAs(item: GalleryItem) = copy(
        state = if (state == PhotoRow.GONE || state == PhotoRow.OLD) PhotoRow.HERE else state,
        replacedBy = null,
        name = item.name,
        type = item.type,
        size = item.size,
        width = item.width,
        height = item.height,
        taken = if (keepsDate(item)) taken else item.taken,
        fileDate = if (keepsDate(item)) fileDate else null,
        added = item.added,
        album = item.album,
        kind = kind ?: item.kind,
        rule = item.rule,
        sha256 = sha256 ?: checksum(item)?.ifEmpty { null },
    )

    companion object {
        private val NOWHERE = Spot("", -1)
    }
}
