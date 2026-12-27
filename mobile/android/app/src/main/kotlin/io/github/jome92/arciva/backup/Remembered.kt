package io.github.jome92.arciva.backup

import java.lang.ref.SoftReference

/** Something that takes long to read, kept as long as nothing has changed. Android may take the memory back. */
class Remembered<T : Any> {
    private class Copy<T>(val state: Any, val value: T)

    private var last: SoftReference<Copy<T>>? = null

    /**
     * `state` has to be from before the reading, so that a change in between counts as a new one. With
     * null, nobody can say whether something has changed. Others who ask meanwhile get the same answer.
     */
    @Synchronized
    fun get(state: Any?, read: () -> T?): T? {
        val copy = last?.get()
        if (state != null && copy?.state == state) return copy.value
        last = null
        val value = read()
        if (state != null && value != null) last = SoftReference(Copy(state, value))
        return value
    }

    /** After a change that the state does not show. */
    @Synchronized
    fun forget() {
        last = null
    }
}
