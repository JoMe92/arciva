package io.github.jome92.arciva.backup

import android.content.Context
import android.os.Build
import android.os.Environment
import android.os.storage.StorageManager
import android.provider.MediaStore

/** Whether the list of photos can be trusted. A photo that is missing in it may only be out of sight. */
class GalleryState(
    /** The drives that are there. */
    val volumes: Set<String>,
    /** Android looks for photos at the moment, for example after a card was put in. */
    val scanning: Boolean,
    /** Another one after Android has made its list anew, with other IDs. */
    val version: String,
    /** Grows with every change of the list. Null before Android 11. */
    val generation: Long?,
) {
    companion object {
        /** As Android calls the storage of the phone itself since version 10. */
        private const val PRIMARY = "external_primary"

        fun of(context: Context) = GalleryState(
            volumes(context), isScanning(context), MediaStore.getVersion(context), generation(context),
        )

        private fun generation(context: Context): Long? = try {
            // Android has one list for all drives.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) MediaStore.getGeneration(context, PRIMARY) else null
        } catch (_: RuntimeException) {
            null
        }

        private fun volumes(context: Context): Set<String> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return MediaStore.getExternalVolumeNames(context)
            return context.getSystemService(StorageManager::class.java).storageVolumes
                .filter { it.state == Environment.MEDIA_MOUNTED || it.state == Environment.MEDIA_MOUNTED_READ_ONLY }
                .mapNotNull { if (it.isPrimary) PRIMARY else it.uuid?.lowercase() }
                .toSet()
        }

        private fun isScanning(context: Context): Boolean = try {
            context.contentResolver.query(MediaStore.getMediaScannerUri(), null, null, null, null)
                // There is always a row. It names the drive only while Android looks at one.
                ?.use { it.moveToFirst() && !it.isNull(0) } ?: false
        } catch (_: RuntimeException) {
            // Not every phone answers this.
            false
        }

        /** The drive of a file, from its path. */
        fun volumeOf(path: String?): String {
            val name = path?.let(CARD::find)?.groupValues?.get(1) ?: return PRIMARY
            return if (name == "emulated" || name == "self") PRIMARY else name.lowercase()
        }

        private val CARD = Regex("^/storage/([^/]+)/")
    }
}
