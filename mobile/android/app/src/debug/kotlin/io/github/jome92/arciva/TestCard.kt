package io.github.jome92.arciva

import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract.Document
import android.provider.DocumentsContract.Root
import android.provider.DocumentsProvider
import java.io.File

/** A memory card for the tests, which cannot put one in. Only debug builds have it. */
class TestCard : DocumentsProvider() {
    override fun onCreate() = true

    // Without a root, Android does not offer it to the user.
    override fun queryRoots(projection: Array<out String>?): Cursor = MatrixCursor(arrayOf(Root.COLUMN_ROOT_ID))

    override fun queryDocument(documentId: String, projection: Array<out String>?): Cursor =
        MatrixCursor(COLUMNS).also { it.add(file(documentId)) }

    override fun queryChildDocuments(parent: String, projection: Array<out String>?, sortOrder: String?): Cursor =
        MatrixCursor(COLUMNS).also { rows -> file(parent).listFiles()?.forEach { file -> rows.add(file) } }

    override fun isChildDocument(parent: String, document: String) = file(document).startsWith(file(parent))

    override fun openDocument(documentId: String, mode: String, signal: CancellationSignal?): ParcelFileDescriptor =
        ParcelFileDescriptor.open(file(documentId), ParcelFileDescriptor.MODE_READ_ONLY)

    private fun file(id: String) = File(root(context!!), id).normalize()
        .also { require(it.startsWith(root(context!!))) }

    private fun MatrixCursor.add(file: File) {
        val type = if (file.isDirectory) Document.MIME_TYPE_DIR else "application/octet-stream"
        val id = "/" + file.relativeTo(root(context!!)).path
        addRow(arrayOf<Any>(id, file.name, type, file.length(), file.lastModified()))
    }

    companion object {
        private val COLUMNS = arrayOf(
            Document.COLUMN_DOCUMENT_ID,
            Document.COLUMN_DISPLAY_NAME,
            Document.COLUMN_MIME_TYPE,
            Document.COLUMN_SIZE,
            Document.COLUMN_LAST_MODIFIED,
        )

        fun root(context: Context) = File(context.cacheDir, "test-card")
    }
}
