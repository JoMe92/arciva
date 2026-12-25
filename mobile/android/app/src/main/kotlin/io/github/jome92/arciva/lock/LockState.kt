package io.github.jome92.arciva.lock

/**
 * Whether somebody has shown that the phone is theirs. It counts for the whole app, because the
 * page opens again after another server was chosen.
 */
class LockState(private val now: () -> Long) {
    private var isOpen = false
    private var leftAt: Long? = null

    /** Whoever chooses a file or answers a message comes back soon and is not asked again. */
    fun isLocked(): Boolean {
        val left = leftAt
        if (left != null && now() - left >= AWAY_MS) isOpen = false
        return !isOpen
    }

    fun unlock() {
        isOpen = true
        leftAt = null
    }

    fun leave() {
        leftAt = now()
    }

    fun comeBack() {
        leftAt = null
    }

    companion object {
        const val AWAY_MS = 60_000L
    }
}
