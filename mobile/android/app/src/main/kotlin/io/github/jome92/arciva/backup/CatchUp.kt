package io.github.jome92.arciva.backup

/** The newest change of the photos on this phone. */
data class GalleryChange(
    /** Android numbers the changes anew if it has to build the gallery again. */
    val gallery: String,
    val change: Long,
) {
    fun isNewerThan(seen: GalleryChange?) = seen == null || gallery != seen.gallery || change > seen.change

    fun write() = "$change $gallery"

    companion object {
        fun read(text: String?): GalleryChange? {
            val (change, gallery) = text?.split(" ", limit = 2)?.takeIf { it.size == 2 } ?: return null
            return change.toLongOrNull()?.let { GalleryChange(gallery, it) }
        }
    }
}

/**
 * Finds photos that Android has told about in vain. If a photo starts the app, WorkManager often plans
 * all work anew at that moment, and with it cancels what the photo was about to start. Why it does so is
 * not asked here: only whether the gallery has changed since the last run that went to its end.
 */
class CatchUp(
    private val enabled: () -> Boolean,
    /** Waits for the next change of the gallery. Returns once that is planned. */
    private val watch: () -> Unit,
    /** Null if the app may not see the photos. */
    private val newest: () -> GalleryChange?,
    private val seen: () -> GalleryChange?,
    /** The last run cannot go on without the user, so another one could not either. */
    private val waitsForUser: () -> Boolean,
    /** Changes nothing if a run is planned already. */
    private val run: () -> Unit,
) {
    /** For each start of the app, also in the background. */
    fun afterStart() {
        if (!enabled()) return
        // First, so that no photo falls in between.
        watch()
        if (!waitsForUser() && newest()?.isNewerThan(seen()) == true) run()
    }

    companion object {
        /**
         * What a run has seen is only news again after another change, also if a file could not be sent.
         * Otherwise each start of the app would try it again.
         */
        fun afterRun(waitsForWifi: Boolean, planForWifi: () -> Unit, note: () -> Unit) {
            // First: once it is noted, only this run knows of the files.
            if (waitsForWifi) planForWifi()
            note()
        }
    }
}
