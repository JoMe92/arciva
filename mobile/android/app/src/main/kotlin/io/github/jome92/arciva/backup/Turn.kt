package io.github.jome92.arciva.backup

/** Only one run sends at a time. Otherwise two could send the same file. */
class Turn {
    private val lock = Object()
    private var taken = false
    private var urgent = 0
    private val missed = mutableSetOf<String>()

    /** Whether somebody sends at the moment. */
    val isTaken get() = synchronized(lock) { taken }

    /** Whether the user waits for another run. The one that sends then makes room for it. */
    val isWanted get() = synchronized(lock) { urgent > 0 }

    /** Waits a moment, as a run that was stopped still ends its last request. */
    fun take(name: String, waitMs: Long, stopped: () -> Boolean): Boolean {
        val end = System.nanoTime() + waitMs * 1_000_000
        synchronized(lock) {
            while (taken || urgent > 0) {
                if (stopped() || System.nanoTime() >= end) {
                    missed += name
                    return false
                }
                lock.wait(minOf(waitMs, STEP_MS).coerceAtLeast(1))
            }
            taken = true
            return true
        }
    }

    /** For what the user has just started. False only if it was stopped. */
    fun takeFirst(stopped: () -> Boolean): Boolean = synchronized(lock) {
        urgent++
        try {
            while (taken && !stopped()) lock.wait(STEP_MS)
            if (stopped()) return false
            taken = true
            true
        } finally {
            urgent--
            lock.notifyAll()
        }
    }

    /** Returns the runs that have asked in vain meanwhile. */
    fun leave(): Set<String> = synchronized(lock) {
        taken = false
        lock.notifyAll()
        missed.toSet().also { missed.clear() }
    }

    private companion object {
        const val STEP_MS = 500L
    }
}
