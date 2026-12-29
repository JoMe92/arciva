package io.github.jome92.arciva.share

import io.github.jome92.arciva.offline.putAway
import io.github.jome92.arciva.offline.vanish
import java.io.File
import java.io.IOException

/**
 * The copies of what other apps have shared. Each belongs to the account that was known when it
 * came, and only this account gets it. Without a known account, it waits for the next login. So
 * nobody sees the photos of somebody else, also if they could not be deleted in time. What comes
 * while the phone is used without a server belongs to the phone, and to no login that follows.
 *
 * `folder/<owner>/<key>/<name of the photo>`
 */
class SharedFolder(private val folder: File) {
    /** Where a photo is copied to. Nobody sees it before `keep`. */
    fun begin(key: String) = File(folder, "$PART$key")

    /**
     * `known`: whose photo it was when it came. Otherwise it is for `now`, who may have logged in
     * meanwhile.
     */
    @Throws(IOException::class)
    fun keep(key: String, known: String?, now: () -> String?) = synchronized(LOCK) {
        // An incoming share for the next login may finish copying after switching to Phone.
        val owner = known ?: now()?.takeUnless { it == PHONE } ?: NOBODY
        val place = File(folder, "$owner/$key")
        place.parentFile!!.mkdirs()
        if (!begin(key).renameTo(place)) throw IOException("The photo could not be kept.")
    }

    /** The oldest first. */
    fun of(owner: String?): List<File> =
        owner?.let { File(folder, it).listFiles() }.orEmpty().filter { KEY.matches(it.name) }.sortedBy(File::getName)

    fun file(owner: String?, key: String): File? =
        if (owner != null && KEY.matches(key)) File(folder, "$owner/$key").listFiles()?.singleOrNull() else null

    fun forget(owner: String?, keys: List<String>) {
        if (owner != null) keys.filter(KEY::matches).forEach { File(folder, "$owner/$it").deleteRecursively() }
    }

    /** All that this account could see, or would see after the next login. */
    fun forgetAll(owner: String?) = synchronized(LOCK) {
        if (owner != null) File(folder, owner).vanish()
        if (owner != PHONE) File(folder, NOBODY).vanish()
    }

    /** `owner` has logged in, and gets what waits for somebody. */
    fun adopt(owner: String) = move(File(folder, NOBODY).listFiles(), owner)

    /**
     * At the start of the app. Earlier versions did not write down whose photos these are: they
     * go to the account that is known now. Without one, nobody can say it, and they are deleted.
     * `kept` are those whose photos may stay. Returns what is to be deleted.
     */
    fun start(known: String?, kept: Set<String>): List<File> {
        if (known != null) {
            move(folder.listFiles { file -> KEY.matches(file.name) }, known)
            adopt(known)
        }
        return folder.putAway { it.name == NOBODY || it.name in kept || it.name.startsWith(PART) }
    }

    /** Nobody has come back for these. */
    fun forgetOld(limit: Long) {
        val all = folder.listFiles().orEmpty()
        val copies = all.filter { it.name.startsWith(PART) } + all.flatMap { it.listFiles().orEmpty().filter(File::isDirectory) }
        copies.filter { it.lastModified() < limit }.forEach(File::deleteRecursively)
    }

    private fun move(copies: Array<File>?, owner: String) = synchronized(LOCK) {
        if (copies.isNullOrEmpty()) return@synchronized
        val place = File(folder, owner).apply { mkdirs() }
        for (copy in copies) copy.renameTo(File(place, copy.name))
    }

    companion object {
        private val LOCK = Any()
        private const val PART = "part-"

        /** For whoever logs in next. No account has this name. */
        private const val NOBODY = "next"

        /** For the library of the phone without a server. No account has this name, so none gets them. */
        const val PHONE = "phone"
        val KEY = Regex("\\d{1,20}-\\d{4,9}\\.(image|video)\\.[A-Za-z0-9.+-]{1,80}")
    }
}
