package io.github.jome92.arciva.offline

import io.github.jome92.arciva.data.MobileData
import java.io.IOException
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Pictures that the user asks for, also with mobile data. It ends when the amount of the month is
 * reached on the way, or when the phone has no space to keep more: these would cost the same again.
 */
class AskedPictures(private val data: MobileData, private val freeSpace: () -> Long, private val ask: (String) -> Boolean) {
    /** Then the user has seen it, and wants them all the same. */
    private val wasUsedUp = data.isUsedUp
    private val arrived = AtomicInteger()
    private val broken = AtomicInteger()
    private val full = AtomicBoolean(false)

    val loaded get() = arrived.get()
    val failed get() = broken.get()
    val isFull get() = full.get()

    fun load(path: String) {
        if (!wasUsedUp && data.isUsedUp) return
        if (freeSpace() <= AnswerStore.LEAST_SPACE) return full.set(true)
        val isThere = try {
            ask(path)
        } catch (_: IOException) {
            false
        }
        (if (isThere) arrived else broken).incrementAndGet()
    }
}
