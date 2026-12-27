package io.github.jome92.arciva.card

import io.github.jome92.arciva.backup.BackupQueue

/** Where the copy of a file goes on the phone, and what Android is told about it. */
data class PhonePlace(val folder: String, val type: String) {
    companion object {
        const val UNKNOWN = "application/octet-stream"

        /**
         * The places to try, the best one first. `known` is the type that Android itself gives to
         * a file with this name.
         *
         * Since Android 15, an app may put only files into `DCIM` that Android knows as photos or
         * videos, and that is not so for half of the RAW formats, such as CR3. They go into the
         * documents. The type must be the one that Android expects for the name, or it writes a
         * number behind the extension if the name is taken: `IMG_1.CR3 (1)`.
         */
        fun of(name: String, type: String, folder: String, known: String?): List<PhonePlace> {
            val besides = PhonePlace(BackupQueue.besides(folder), known?.takeUnless(::isMedia) ?: UNKNOWN)
            // Also a video whose extension Android takes for a picture, and the other way round.
            val fits = known != null && known.substringBefore('/') == type.substringBefore('/')
            return if (fits) listOf(PhonePlace(folder, known), besides) else listOf(besides)
        }

        /** Whether Android can have given this name to a file with the other one, if that was taken. */
        fun isNameOf(name: String, wanted: String): Boolean {
            if (name.equals(wanted, ignoreCase = true)) return true
            val (stem, extension) = wanted.substringBeforeLast('.') to wanted.substringAfterLast('.')
            val number = name.removePrefix("$stem (").removeSuffix(").$extension")
            return number.isNotEmpty() && number.all(Char::isDigit) && name == "$stem ($number).$extension"
        }

        private fun isMedia(type: String) = type.startsWith("image/") || type.startsWith("video/")
    }
}
