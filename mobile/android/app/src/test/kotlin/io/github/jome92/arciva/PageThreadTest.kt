package io.github.jome92.arciva

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PageThreadTest {
    /** The whole app would end with an error on the thread that all plugins share. */
    @Test
    fun aCallAfterThePageHasGoneIsNoError() {
        val done = mutableListOf<Int>()
        val go = CountDownLatch(1)
        val thread = pageThread()
        thread.execute {
            go.await()
            done += 1
        }
        thread.execute { done += 2 }
        thread.shutdown()
        thread.execute { done += 3 }
        go.countDown()
        assertTrue(thread.awaitTermination(10, TimeUnit.SECONDS))
        // What was asked before still gets done, in its order.
        assertEquals(listOf(1, 2), done)
    }

    @Test
    fun aClockOfAPageThatHasGoneDoesNothing() {
        var done = 0
        val clock = pageClock()
        clock.shutdownNow()
        clock.schedule({ done += 1 }, 0, TimeUnit.SECONDS)
        assertTrue(clock.awaitTermination(10, TimeUnit.SECONDS))
        assertEquals(0, done)
    }
}
