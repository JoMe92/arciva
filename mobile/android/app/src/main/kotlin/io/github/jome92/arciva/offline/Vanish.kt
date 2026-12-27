package io.github.jome92.arciva.offline

import java.io.File
import java.util.UUID

private const val GONE = "gone-"

/**
 * Deletes a folder that nobody may see any more. Many pictures take seconds, and the app can end
 * meanwhile. So the folder first gets another name, all at once, and `putAway` finds at the next
 * start what is left of it.
 */
internal fun File.vanish(delete: (File) -> Unit = { it.deleteRecursively() }) {
    if (exists()) delete(renamed() ?: this)
}

/**
 * Takes away what an end of the app has left in this folder, and the folders in it that `isKept`
 * does not name. Returns what is to be deleted, which may take a while.
 */
internal fun File.putAway(isKept: (File) -> Boolean): List<File> = listFiles().orEmpty().mapNotNull {
    if (it.name.startsWith(GONE)) it else if (isKept(it)) null else it.renamed()
}

private fun File.renamed(): File? = File(parentFile, "$GONE${UUID.randomUUID()}").takeIf(::renameTo)
