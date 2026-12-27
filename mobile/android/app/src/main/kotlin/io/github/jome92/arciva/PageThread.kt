package io.github.jome92.arciva

import com.getcapacitor.Plugin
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

/**
 * Asks the user something in a window of Android. Once the page is gone, Android refuses that with
 * an error, which would end the whole app as well. Only the thread of the interface knows for sure.
 */
fun Plugin.whileOpen(ask: () -> Unit) = activity.runOnUiThread { if (!activity.isDestroyed) ask() }
