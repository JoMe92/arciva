package io.github.jome92.arciva.card

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import io.github.jome92.arciva.backup.BackupQueue
import io.github.jome92.arciva.backup.FileOrigin
import io.github.jome92.arciva.backup.SourceFile
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream

/** A photo or video on a memory card or drive. */
class CardFile(
    private val context: Context,
    private val uri: Uri,
    override val name: String,
    override val type: String,
    override val folder: String?,
    override val size: Long,
    val modified: Long,
    override val project: String?,
    isCard: Boolean,
) : SourceFile {
    override val origin = if (isCard && !BackupQueue.isOfPhone(folder)) FileOrigin.CARD else FileOrigin.FOLDER

    // Not the address: it can be another one when the card is put in again.
    override val key = listOfNotNull(folder, name).joinToString("/")
    override val version = "$size-$modified-${project.orEmpty()}"

    override fun open(): InputStream =
        context.contentResolver.openInputStream(uri) ?: throw FileNotFoundException(name)
}

/** A folder that the user has chosen on a memory card or drive. */
class Card(private val context: Context, private val tree: Uri) {
    private class Folder(val id: String, val path: String?)

    val name: String get() = query(DocumentsContract.getTreeDocumentId(tree)) ?: "Card"

    /** Photos and videos in all folders, in the order of their names. */
    @Throws(IOException::class)
    fun files(project: String? = null): List<CardFile> {
        val found = mutableListOf<CardFile>()
        val isCard = isRemovable(tree)
        val folders = ArrayDeque(listOf(Folder(DocumentsContract.getTreeDocumentId(tree), null)))
        while (folders.isNotEmpty()) {
            val folder = folders.removeFirst()
            val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, folder.id)
            val rows = try {
                context.contentResolver.query(children, COLUMNS, null, null, null)
            } catch (error: RuntimeException) {
                // Drives tell in many ways that they were removed.
                throw IOException(error)
            } ?: throw IOException("The card is gone.")
            rows.use { row ->
                while (row.moveToNext()) {
                    val name = row.getString(1) ?: continue
                    if (row.getString(2) == Document.MIME_TYPE_DIR) {
                        if (!name.startsWith(".")) {
                            folders += Folder(row.getString(0), listOfNotNull(folder.path, name).joinToString("/"))
                        }
                        continue
                    }
                    val type = MediaKinds.typeOf(name) ?: continue
                    if (row.getLong(3) <= 0) continue
                    found += CardFile(
                        context,
                        DocumentsContract.buildDocumentUriUsingTree(tree, row.getString(0)),
                        name,
                        type,
                        folder.path,
                        size = row.getLong(3),
                        modified = row.getLong(4),
                        project = project,
                        isCard = isCard,
                    )
                }
            }
        }
        return found.sortedBy(CardFile::key)
    }

    private fun query(id: String): String? = try {
        context.contentResolver.query(
            DocumentsContract.buildDocumentUriUsingTree(tree, id),
            arrayOf(Document.COLUMN_DISPLAY_NAME),
            null,
            null,
            null,
        )?.use { if (it.moveToFirst()) it.getString(0) else null }
    } catch (_: RuntimeException) {
        null
    }

    companion object {
        /** Android shows the storage of the phone in the same list, and calls it `primary` or `home`. */
        private const val STORAGE = "com.android.externalstorage.documents"
        private val OF_PHONE = setOf("primary", "home")

        fun isRemovable(tree: Uri) = isRemovable(tree.authority, DocumentsContract.getTreeDocumentId(tree))

        /** `id` is that of the chosen folder: the name of the drive, ":", and the path. */
        fun isRemovable(authority: String?, id: String): Boolean {
            val drive = id.substringBefore(':', "")
            return authority == STORAGE && drive.isNotEmpty() && drive !in OF_PHONE &&
                !BackupQueue.isOfPhone(id.substringAfter(':'))
        }

        private val COLUMNS = arrayOf(
            Document.COLUMN_DOCUMENT_ID,
            Document.COLUMN_DISPLAY_NAME,
            Document.COLUMN_MIME_TYPE,
            Document.COLUMN_SIZE,
            Document.COLUMN_LAST_MODIFIED,
        )
    }
}
