package io.github.jome92.arciva.library

import android.graphics.Bitmap
import android.os.ParcelFileDescriptor
import java.io.File

/** The same Chroma Lab version as the page. A build or ABI without it uses the page's worker. */
object DeviceRenderer {
    val available by lazy {
        try {
            System.loadLibrary("arciva_android")
            true
        } catch (_: UnsatisfiedLinkError) {
            false
        }
    }

    private external fun render(bitmap: Bitmap, edits: String, edge: Int, quality: Int, fd: Int): Boolean

    /** The caller owns a new private file, and removes it if this fails. */
    fun write(bitmap: Bitmap, edits: String, edge: Int, quality: Int, file: File): Boolean {
        if (!available || bitmap.hasAlpha() || bitmap.config != Bitmap.Config.ARGB_8888) return false
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_WRITE_ONLY).use {
            render(bitmap, edits, edge, quality, it.fd)
        }
    }
}
