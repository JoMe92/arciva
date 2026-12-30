package io.github.jome92.arciva.library

import java.io.IOException
import java.util.concurrent.CancellationException
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

/**
 * WebView calls and exports already have their own threads. Reserve space before decoding
 * there, without holding the queue lock during I/O or calling back into the WebView.
 */
internal class PictureBudget(private val capacity: Long) {
    enum class Priority { DETAIL, GRID, EXPORT }

    private class Ticket(val priority: Priority, val bytes: Long)

    private val lock = ReentrantLock()
    private val changed = lock.newCondition()
    private val waiting = mutableListOf<Ticket>()
    private var used = 0L
    private var active = 0
    private var preferred = 0

    /** Leave room for the oldest export after three foreground jobs, even if a small tile fits. */
    private fun next(): Ticket? {
        if (preferred >= 3) waiting.firstOrNull { it.priority == Priority.EXPORT }?.let { return it }
        return waiting.minByOrNull { it.priority }
    }

    /** A newer position or a closing page can wake a waiter before the running codec returns. */
    fun reconsider() = lock.withLock { changed.signalAll() }

    fun <T> run(
        priority: Priority,
        bytes: Long = capacity,
        wanted: () -> Boolean = { true },
        action: () -> T,
    ): T {
        val ticket = Ticket(priority, bytes.coerceIn(1, capacity))
        lock.withLock {
            waiting.add(ticket)
            try {
                while (true) {
                    if (!wanted()) throw IOException("Picture no longer needed.")
                    if (next() === ticket && active < 3 && ticket.bytes <= capacity - used) break
                    changed.await()
                }
                used += ticket.bytes
                active++
                if (priority == Priority.EXPORT) preferred = 0
                else if (waiting.any { it.priority == Priority.EXPORT }) preferred++
            } catch (error: InterruptedException) {
                Thread.currentThread().interrupt()
                throw IOException(error)
            } finally {
                waiting.remove(ticket)
                changed.signalAll()
            }
        }
        try {
            return action()
        } finally {
            lock.withLock {
                active--
                used -= ticket.bytes
                changed.signalAll()
            }
        }
    }
}

/** Share bytes, never a stream with a shared read position. One set of jobs per WebView. */
internal class PreviewJobs {
    internal class Request {
        @Volatile
        var cancelled = false
            private set

        @Volatile
        var stopProvider: (() -> Unit)? = null

        fun check() {
            if (cancelled) throw IOException("Preview cancelled.")
        }

        fun cancel() {
            cancelled = true
            stopProvider?.invoke()
        }
    }

    private class Job(load: (Request) -> ByteArray) {
        val request = Request()
        val task = FutureTask { load(request) }
    }

    private val jobs = mutableMapOf<String, Job>()

    fun read(key: String, load: (Request) -> ByteArray): ByteArray {
        val job = synchronized(jobs) { jobs.getOrPut(key) { Job(load) } }
        try {
            job.task.run() // FutureTask starts the work only once.
            return job.task.get().also { job.request.check() }
        } catch (error: CancellationException) {
            throw IOException(error)
        } catch (error: InterruptedException) {
            Thread.currentThread().interrupt()
            throw IOException(error)
        } catch (error: ExecutionException) {
            throw error.cause ?: error
        } finally {
            if (job.task.isDone) synchronized(jobs) { jobs.remove(key, job) }
        }
    }

    /** No reader on this page is left. A replacement page must be free to retry the same key. */
    fun cancelAll() {
        val obsolete = synchronized(jobs) { jobs.values.toList().also { jobs.clear() } }
        for (job in obsolete) {
            job.task.cancel(false)
            job.request.cancel()
        }
    }
}
