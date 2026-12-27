package io.github.jome92.arciva

import java.util.concurrent.ExecutorService
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * One thread for a plugin, until its page is gone. A page can still ask for something while Android
 * already closes it. Nobody waits for the answer then, and an error here would end the whole app.
 */
fun pageThread(): ExecutorService =
    ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS, LinkedBlockingQueue(), ThreadPoolExecutor.DiscardPolicy())
