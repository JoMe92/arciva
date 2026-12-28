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
import java.io.FileNotFoundException
import java.io.FileOutputStream
import kotlin.concurrent.thread

/** A memory card for the tests, which cannot put one in. Only debug builds have it. */
class TestCard : DocumentsProvider() {
    override fun onCreate() = true

    // Without a root, Android does not offer it to the user.
    override fun queryRoots(projection: Array<out String>?): Cursor = MatrixCursor(arrayOf(Root.COLUMN_ROOT_ID))

    override fun queryDocument(documentId: String, projection: Array<out String>?): Cursor =
        MatrixCursor(COLUMNS).also { it.add(file(documentId)) }

    override fun queryChildDocuments(parent: String, projection: Array<out String>?, sortOrder: String?): Cursor {
        if (isOut) throw FileNotFoundException("No root")
        return MatrixCursor(COLUMNS).also { rows -> file(parent).listFiles()?.forEach { file -> rows.add(file) } }
    }

    /** Android asks this before it opens a file. Like a real card, it answers with an error then. */
    override fun isChildDocument(parent: String, document: String): Boolean {
        val name = file(document).name
        if (name == pulledAt && !pulledInside) isOut = true
        require(!isOut && name != lost) { "Failed to determine if $document is child of $parent" }
        return file(document).startsWith(file(parent))
    }

    override fun openDocument(documentId: String, mode: String, signal: CancellationSignal?): ParcelFileDescriptor {
        val file = file(documentId)
        if (file.name != pulledAt) return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        val (from, to) = ParcelFileDescriptor.createReliablePipe()
        thread {
            try {
                FileOutputStream(to.fileDescriptor).write(file.readBytes().copyOf(file.length().toInt() / 2))
            } finally {
                isOut = true
                to.closeWithError("The card is gone.")
            }
        }
        return from
    }

    private fun file(id: String) = File(root(context!!), id).normalize()
        .also { require(it.startsWith(root(context!!))) }

    private fun MatrixCursor.add(file: File) {
        val type = if (file.isDirectory) Document.MIME_TYPE_DIR else "application/octet-stream"
        val id = "/" + file.relativeTo(root(context!!)).path
        addRow(arrayOf<Any>(id, file.name, type, file.length(), file.lastModified()))
    }

    companion object {
        /** The card is pulled out when this file is opened, or with `pulledInside` in its middle. */
        @Volatile
        var pulledAt: String? = null

        @Volatile
        var pulledInside = false

        @Volatile
        var isOut = false

        /** Still in the list, but nobody can open it any more. */
        @Volatile
        var lost: String? = null

        fun putIn() {
            pulledAt = null
            isOut = false
            lost = null
        }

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
