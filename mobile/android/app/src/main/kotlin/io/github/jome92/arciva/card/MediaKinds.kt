package io.github.jome92.arciva.card

/** Which files are photos and videos, the same as `photoFiles.ts` in the interface. */
object MediaKinds {
    private val images = mapOf(
        "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "png" to "image/png", "webp" to "image/webp",
        "gif" to "image/gif", "tif" to "image/tiff", "tiff" to "image/tiff", "heic" to "image/heic",
        "heif" to "image/heif", "hif" to "image/heif", "avif" to "image/avif", "dng" to "image/x-adobe-dng",
        "cr2" to "image/x-canon-cr2", "nef" to "image/x-nikon-nef", "nrw" to "image/x-nikon-nrw",
        "arw" to "image/x-sony-arw", "raf" to "image/x-fuji-raf", "orf" to "image/x-olympus-orf",
        "rw2" to "image/x-panasonic-rw2", "pef" to "image/x-pentax-pef", "srw" to "image/x-samsung-srw",
    )
    private val otherRaw =
        ("3fr cr3 crw dcr erf fff iiq kdc mef mos mrw ori raw rwl sr2 srf x3f").split(' ').toSet()
    private val videos = mapOf(
        "mp4" to "video/mp4", "m4v" to "video/mp4", "mov" to "video/quicktime", "3gp" to "video/3gpp",
        "avi" to "video/x-msvideo", "mkv" to "video/x-matroska", "webm" to "video/webm",
        "mpg" to "video/mpeg", "mpeg" to "video/mpeg", "mts" to "video/mp2ts", "m2ts" to "video/mp2ts",
        "wmv" to "video/x-ms-wmv",
    )

    /** The type of a photo or video. Null for everything else on a card. */
    fun typeOf(name: String): String? {
        // macOS puts these next to the photos.
        if (name.startsWith("._")) return null
        val extension = name.substringAfterLast('.', "").lowercase()
        return images[extension] ?: videos[extension] ?: "image/x-raw".takeIf { extension in otherRaw }
    }
}
