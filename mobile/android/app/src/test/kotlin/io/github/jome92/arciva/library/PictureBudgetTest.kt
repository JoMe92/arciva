package io.github.jome92.arciva.library

import io.github.jome92.arciva.library.PictureBudget.Priority
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import org.junit.Assert.*
import org.junit.Test

class PictureBudgetTest {
    private val slots = PictureBudget(10)

    @Test
    fun `details pass a waiting export at most three times`() {
        val threads = Executors.newFixedThreadPool(6)
        val order = mutableListOf<Int>()
        try {
            slots.run(Priority.EXPORT) {
                for (id in 0..5) {
                    val queued = CountDownLatch(1)
                    val priority = when (id) {
                        0 -> Priority.EXPORT
                        1 -> Priority.GRID
                        else -> Priority.DETAIL
                    }
                    threads.execute {
                        slots.run(priority, wanted = { queued.countDown(); true }) { order.add(id) }
                    }
                    assertTrue(queued.await(10, TimeUnit.SECONDS))
                }
            }
            threads.shutdown()
            assertTrue(threads.awaitTermination(10, TimeUnit.SECONDS))
            assertEquals(listOf(2, 3, 4, 0, 5, 1), order)
        } finally {
            threads.shutdownNow()
        }
    }

    @Test
    fun `small previews share space and cancelled work leaves the queue without decoding`() {
        val threads = Executors.newFixedThreadPool(2)
        val queued = CountDownLatch(1)
        val wanted = AtomicBoolean(true)
        try {
            slots.run(Priority.GRID, 7) {
                val fits = threads.submit<Int> { slots.run(Priority.GRID, 3) { 42 } }
                assertEquals(42, fits.get(10, TimeUnit.SECONDS))
                val tooBig = threads.submit {
                    assertThrows(IOException::class.java) {
                        slots.run(Priority.GRID, 4, { queued.countDown(); wanted.get() }) { fail() }
                    }
                }
                assertTrue(queued.await(10, TimeUnit.SECONDS))
                wanted.set(false)
                slots.reconsider()
                tooBig.get(10, TimeUnit.SECONDS)
            }
        } finally {
            threads.shutdownNow()
        }
    }

    @Test
    fun `a failed decode releases all space`() {
        assertThrows(IOException::class.java) { slots.run(Priority.DETAIL) { throw IOException() } }
        assertEquals(5, slots.run(Priority.EXPORT) { 5 })
    }

    @Test
    fun `closing the page cancels the provider and a replacement can ask again`() {
        val jobs = PreviewJobs()
        val cancelled = AtomicBoolean(false)
        assertThrows(IOException::class.java) {
            jobs.read("a") { request ->
                request.stopProvider = { cancelled.set(true) }
                jobs.cancelAll()
                assertThrows(IOException::class.java) { request.check() }
                assertArrayEquals(byteArrayOf(2), jobs.read("a") { byteArrayOf(2) })
                byteArrayOf(1)
            }
        }
        assertTrue(cancelled.get())
    }
}
