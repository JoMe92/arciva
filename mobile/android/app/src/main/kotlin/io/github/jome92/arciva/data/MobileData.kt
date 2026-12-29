package io.github.jome92.arciva.data

/** What the network of the phone is like at the moment. */
data class NetworkNow(val connected: Boolean, val metered: Boolean, val saver: Boolean)

/**
 * `used` is what Android names as the network of the app. While it tells that the last network is
 * gone, it still names that one, and nothing comes after that. So the `lost` one does not count.
 * Any other does at once: it may cost money, even if Android has not told of it yet.
 *
 * If nobody knows whether it costs money (`isMetered` is null), it does.
 */
fun <N : Any> networkOf(used: N?, lost: N?, isMetered: Boolean?, saver: Boolean): NetworkNow {
    val isThere = used != null && used != lost
    return NetworkNow(connected = isThere, metered = isThere && isMetered != false, saver = saver)
}

/** What the user allows on a network that costs money. */
enum class Choice { NOTHING, LISTS, PICTURES, EVERYTHING }

/** What may cross the network. */
enum class State { FULL, SAVING, NONE }

/** Numbers and settings that outlive the app. */
interface DataMemory {
    var choice: Choice
    var limit: Long

    /** The month that the numbers are about, such as `2026-12`. */
    var month: String
    var total: Long
    var pictures: Long
    var uploads: Long

    /** What Android had counted for this app at the last look, and whether that network was metered. */
    var counted: Long
    var wasMetered: Boolean
}

/**
 * Decides what may cross the network, and counts what did. Knows nothing of Android.
 *
 * Android counts the bytes of an app without saying on which network. So this looks at the
 * number whenever the network changes, and in between.
 */
class MobileData(
    private val memory: DataMemory,
    private val network: () -> NetworkNow,
    /** All bytes of this app since the phone was started. Negative if Android does not say it. */
    private val counted: () -> Long,
    private val clock: () -> Long,
    private val month: () -> String,
    private val onChange: () -> Unit = {},
) {
    class Allowed(val until: Long?, val project: String?)

    /** Everything that the interface shows about it. */
    class Status(
        val network: NetworkNow,
        val state: State,
        val reason: String?,
        val choice: Choice,
        val limit: Long,
        val total: Long,
        val pictures: Long,
        val uploads: Long,
        val allowed: Allowed?,
        /** The same for large files. Mobile data that is allowed for a project is for its pictures only. */
        val large: State,
    )

    /** For single actions, see [Weight]. */
    val permits = Permits()

    private var allowed: Allowed? = null
    private var last: List<Any?>? = null

    @Synchronized
    fun status(): Status {
        val now = network()
        count(now)
        val still = allowed?.takeIf { now.metered && (it.until == null || clock() < it.until) }
        allowed = still
        val (state, reason) = decide(now, still != null)
        return Status(
            now, state, reason, memory.choice, memory.limit, memory.total, memory.pictures, memory.uploads, still,
            large = decide(now, still != null && still.project == null).first,
        )
    }

    private fun decide(now: NetworkNow, isAllowed: Boolean): Pair<State, String?> = when {
        !now.connected -> State.NONE to "no-connection"
        !now.metered -> State.FULL to null
        memory.choice == Choice.NOTHING -> State.NONE to "choice"
        isAllowed -> State.FULL to null
        memory.choice == Choice.PICTURES && memory.total >= memory.limit -> State.SAVING to "month"
        now.saver -> State.SAVING to "saver"
        memory.choice == Choice.EVERYTHING -> State.FULL to null
        memory.choice == Choice.LISTS -> State.SAVING to "metered"
        else -> State.FULL to null
    }

    /** The network, a setting or the time has changed. Tells the interface if it makes a difference. */
    fun look(): Status {
        val status = status()
        val seen = listOf(status.network, status.state, status.reason, status.allowed?.until, status.allowed?.project, status.large)
        val isNew = synchronized(this) { (seen != last).also { last = seen } }
        if (isNew) onChange()
        return status
    }

    fun choose(choice: Choice, limit: Long?) {
        synchronized(this) {
            memory.choice = choice
            if (limit != null) memory.limit = limit.coerceAtLeast(0)
            if (choice == Choice.NOTHING) allowed = null
        }
        look()
    }

    /** For a while, pictures are loaded as on Wi-Fi. Without both, no longer. */
    fun allow(minutes: Long?, project: String?) {
        synchronized(this) {
            allowed = if (minutes == null && project == null || memory.choice == Choice.NOTHING) {
                null
            } else {
                Allowed(minutes?.let { clock() + it * MINUTE }, project)
            }
        }
        look()
    }

    /** Ends what was allowed for a project or a single action. Nobody would end it any more. */
    fun forgetPage() {
        permits.endAll()
        synchronized(this) { if (allowed?.project != null) allowed = null }
        look()
    }

    /**
     * How many bytes the backup may still send on the present network. Null without a limit. Its
     * rules ask for mobile data themselves, so only "nothing" and the amount of the month count.
     */
    fun left(): Long? {
        val status = status()
        return when {
            !status.network.metered -> null
            status.choice == Choice.NOTHING -> 0
            status.choice == Choice.PICTURES -> (status.limit - status.total).coerceAtLeast(0)
            else -> null
        }
    }

    /** Whether the user has set an amount for the month, and it is reached. */
    val isUsedUp get() = status().reason == "month"

    /** The user wants nothing at all to cross a network that costs money. */
    val isForbidden get() = memory.choice == Choice.NOTHING

    /**
     * Whether something of this size may be loaded or sent without a question. Null if nobody knows
     * the size: then it could be more than what is left of the month.
     */
    fun may(bytes: Long?): Pair<Boolean, String?> = synchronized(this) {
        val status = status()
        val (state, reason) = decide(status.network, status.allowed != null && status.allowed.project == null)
        val left = if (status.allowed != null && status.allowed.project == null) null else left()
        when {
            state != State.FULL -> false to reason
            left != null && bytes == null -> false to "unknown"
            left != null && bytes!! > left -> false to "month"
            else -> true to null
        }
    }

    /** The last look at a question of the interface before it leaves the phone. */
    fun lets(weight: Weight, path: String): Boolean {
        val status = status()
        return when {
            !status.network.metered -> true
            status.choice == Choice.NOTHING -> false
            weight == Weight.SMALL -> true
            weight == Weight.PART -> status.state == State.FULL || permits.covers(path)
            else -> status.large == State.FULL || permits.covers(path)
        }
    }

    /**
     * Whether work that goes on without the interface may use the present network. `isAsked`: the
     * user has said yes to exactly this. `pastLimit`: knowing that it is more than what is left.
     * Null if it may, or why not.
     */
    fun whyNot(isAsked: Boolean, pastLimit: Boolean): String? {
        val status = status()
        return when {
            !status.network.metered -> null
            status.choice == Choice.NOTHING -> "choice"
            isAsked && pastLimit -> null
            status.choice == Choice.PICTURES && status.total >= status.limit -> "month"
            isAsked || status.large == State.FULL -> null
            else -> "wifi"
        }
    }

    /**
     * Whole projects that the user keeps on the phone. They do not use what is allowed for some
     * minutes, to look at photos.
     */
    val mayFill get() = status().let { it.state == State.FULL && it.allowed == null }

    /** Whether Android may load a file now, and go on with it on a metered network. */
    enum class Download { ASK, ANY_NETWORK, ONLY_FREE }

    /**
     * Counts it, too, unless the app loads it itself: then Android counts it with the rest of the app.
     * Takes the permission that the interface has got for it.
     */
    fun download(path: String, bytes: Long?, isOwn: Boolean = false): Download {
        val status = status()
        if (!status.network.metered) {
            // One that began on Wi-Fi would else go on at the bus stop.
            val isAlways = status.choice == Choice.EVERYTHING && !status.network.saver
            return if (isAlways) Download.ANY_NETWORK else Download.ONLY_FREE
        }
        if (status.choice == Choice.NOTHING || !permits.take(path) && !may(bytes).first) return Download.ASK
        if (!isOwn) addDownload(bytes ?: 0)
        return Download.ANY_NETWORK
    }

    /** Of the system, which loads it for the app. Its bytes are not among those of the app. */
    fun addDownload(bytes: Long) = add { memory.total += bytes }

    fun addPicture(bytes: Long) = add { memory.pictures += bytes }

    fun addUpload(bytes: Long) = add { memory.uploads += bytes }

    private fun add(action: () -> Unit) {
        synchronized(this) {
            val now = network()
            count(now)
            if (!now.metered) return
            action()
            // If Android does not count.
            memory.total = maxOf(memory.total, memory.pictures + memory.uploads)
        }
        // This can have been the last of the month.
        look()
    }

    /** Android knows the bytes on mobile data for sure, but only hours later. */
    @Synchronized
    fun correct(mobile: Long) {
        count(network())
        memory.total = maxOf(memory.total, mobile)
    }

    private fun count(now: NetworkNow) {
        val present = counted()
        val month = month()
        // Less than before: the phone was started again.
        val new = if (present < memory.counted) present else present - memory.counted
        if (month != memory.month) {
            memory.month = month
            memory.total = 0
            memory.pictures = 0
            memory.uploads = 0
        }
        if (present >= 0) {
            if (memory.wasMetered) memory.total += new
            memory.counted = present
        }
        memory.wasMetered = now.connected && now.metered
    }

    companion object {
        const val USUAL_LIMIT = 500L * 1024 * 1024
        private const val MINUTE = 60_000L
    }
}
