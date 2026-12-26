package io.github.jome92.arciva.backup

import io.github.jome92.arciva.ApiError
import io.github.jome92.arciva.ArcivaApi
import io.github.jome92.arciva.KnownFile
import io.github.jome92.arciva.library.Marks

/** What an upload brings along from the library of the phone. An older server ignores it. */
class Wish(
    /** The ID that the phone gave the photo. The answer names the one that counts. */
    val assetId: String,
    val marks: Marks?,
    /** The interface sends the edits as soon as somebody opens the app. */
    val editsFollow: Boolean,
)

/** The local library, as far as the backup needs it. Files without a row there change nothing. */
interface PhoneLibrary {
    fun keepChecksum(file: SourceFile, sha256: String)

    /** Null if the library does not know the file. */
    fun wish(file: SourceFile, sha256: String, project: String?): Wish?

    /** The server has named the ID that counts. The file may still be on its way. */
    fun named(file: SourceFile, sha256: String, assetId: String)

    /** What the server has of a file. */
    fun follow(file: SourceFile, sha256: String, known: KnownFile)

    /** The same for photos by their ID in the library, in one step. */
    fun follow(photos: Map<String, KnownFile>)

    /** Checksums by the ID of the photo: of all, or only of those that the server does not seem to have. */
    fun checksums(all: Boolean): Map<String, String>

    companion object {
        /** The server takes the ID and the marks of the phone. */
        const val PHONE_IDS = "phone-ids"
        private const val AT_ONCE = 1_000

        /**
         * Asks what the server has of the photos in the library. They may have come from a
         * computer, before there was a library, or be in the trash since then.
         */
        fun askAgain(api: ArcivaApi, library: PhoneLibrary, all: Boolean): Boolean {
            try {
                for (batch in library.checksums(all).entries.chunked(AT_ONCE)) {
                    val states = api.check(batch.map { it.value }.distinct())
                    library.follow(batch.mapNotNull { (id, sha256) -> states[sha256]?.let { id to it } }.toMap())
                }
                return true
            } catch (error: ApiError) {
                // The backup is more important.
                if (error.status == 401) throw error
                return false
            }
        }
    }
}
