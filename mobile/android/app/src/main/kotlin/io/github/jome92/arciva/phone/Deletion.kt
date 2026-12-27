package io.github.jome92.arciva.phone

/**
 * Deletes what `SpaceOnPhone` has found. Android asks the user, but only about files that it knows
 * as photos. RAW files of a camera are often unknown to it, and the app can delete those that it
 * has made itself. They wait for the answer about the others, and stay after a no.
 */
class Deletion<T : Any>(
    private val found: SpaceOnPhone.Found<T>,
    isKnown: (T) -> Boolean,
    /**
     * So many last copies may go without a question of Android, as the interface has asked about
     * them. If there are more, all of them stay.
     */
    agreed: Int,
    private val isAsBefore: (T) -> Boolean,
    private val deleteOwn: (T) -> Boolean,
) {
    class Ended(
        val deleted: Int,
        val kept: Int,
        /** Last copies that went without a question of Android. */
        val unasked: Int,
    )

    /** Android asks about these, and deletes them after a yes. */
    val asked: List<T>
    private val own: List<T>
    private val held: Int

    init {
        val (known, others) = found.safe.partition(isKnown)
        val last = unasked(found, isKnown)
        asked = known
        own = if (last.size > agreed) others - last else others
        held = others.size - own.size
    }

    /** After the answer of the user, or at once if there is nothing that Android asks about. */
    fun end(allowed: Boolean): Ended {
        if (!allowed) return Ended(0, found.kept, 0)
        // The question can have been open for long.
        val gone = own.filter { isAsBefore(it) && deleteOwn(it) }
        return Ended(asked.size + gone.size, found.kept + held + own.size - gone.size, gone.count(found.lastCopies::contains))
    }

    companion object {
        /** Last copies that Android does not ask about. */
        fun <T : Any> unasked(found: SpaceOnPhone.Found<T>, isKnown: (T) -> Boolean) =
            found.lastCopies.filterNotTo(mutableSetOf(), isKnown)
    }
}
