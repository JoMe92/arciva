package io.github.jome92.arciva.library

import android.database.sqlite.SQLiteException
import android.util.Log
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.KnownFile
import io.github.jome92.arciva.backup.PhoneLibrary
import io.github.jome92.arciva.backup.PhonePhoto
import io.github.jome92.arciva.backup.Queued
import io.github.jome92.arciva.backup.SourceFile
import io.github.jome92.arciva.backup.Wish

/**
 * The library for one run of the backup. If it cannot be written, for example because the phone
 * is full, the photos are sent all the same. [PhoneLibrary.askAgain] makes up for it later.
 */
class BackupLibrary(private val store: LibraryStore, private val scope: String) : PhoneLibrary {
    private fun find(file: SourceFile, sha256: String): PhotoRow? {
        val photo = (if (file is Queued) file.file else file) as? PhonePhoto
        return store.find(scope, photo?.spot, file.version, sha256)
    }

    private fun <T> attempt(action: () -> T): T? = try {
        action()
    } catch (error: SQLiteException) {
        Log.w(TAG, "The library cannot be used", error)
        null
    }

    private fun tell(renamed: List<Renamed>?) {
        LibraryEvents.renamed(renamed ?: return)
        LibraryEvents.changed()
    }

    override fun keepChecksum(file: SourceFile, sha256: String) = tell(
        attempt {
            val photo = find(file, sha256)
            if (photo == null || photo.sha256 != null) null else store.keepChecksum(scope, photo.id, sha256)
        },
    )

    override fun wish(file: SourceFile, sha256: String, project: String?): Wish? = attempt {
        // The server refuses what does not look like its own IDs.
        val photo = find(file, sha256)?.takeIf { LibraryStore.isId(it.id) } ?: return@attempt null
        Wish(photo.id, project?.let { store.marks(photo.id, it) }?.let(Marks::of), store.hasEdits(photo.id))
    }

    override fun named(file: SourceFile, sha256: String, assetId: String) = tell(
        attempt {
            val photo = find(file, sha256)
            if (photo == null || photo.id == assetId) null else store.follow(scope, listOf(Said(photo.id, assetId, photo.state, photo.onServer)))
        },
    )

    override fun follow(file: SourceFile, sha256: String, known: KnownFile) {
        val photo = attempt { find(file, sha256) } ?: return
        follow(mapOf(photo.id to known))
    }

    override fun follow(photos: Map<String, KnownFile>) =
        tell(attempt { store.follow(scope, photos.map { (id, known) -> said(id, known) }) })

    private fun said(id: String, known: KnownFile) = Said(
        id,
        known.assetId,
        when (known.state) {
            ArcivaApi.TRASHED -> PhotoRow.TRASHED
            ArcivaApi.DELETED -> PhotoRow.DELETED
            else -> PhotoRow.HERE
        },
        onServer = known.state == ArcivaApi.PRESENT,
    )

    override fun checksums(all: Boolean): Map<String, String> = attempt { store.checksums(scope, all) }.orEmpty()

    private companion object {
        const val TAG = "Arciva"
    }
}
