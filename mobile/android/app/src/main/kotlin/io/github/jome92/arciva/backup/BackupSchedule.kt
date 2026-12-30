package io.github.jome92.arciva.backup

import android.content.Context
import android.os.Build
import android.provider.MediaStore
import android.util.Log
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.Operation
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import io.github.jome92.arciva.Server
import io.github.jome92.arciva.card.CardWorker
import io.github.jome92.arciva.download.Downloads
import io.github.jome92.arciva.forLog
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** When the backup runs: after new photos, a few times a day, and if the user asks for it. */
object BackupSchedule {
    const val RUN = "backup"
    const val MOBILE = "backup-mobile"
    private const val NEW_PHOTOS = "backup-new-photos"
    private const val REGULAR = "backup-regular"

    /** Follows the settings. */
    fun update(context: Context) {
        val work = WorkManager.getInstance(context)
        val settings = BackupSettings(context)
        if (!settings.enabled) {
            work.cancelUniqueWork(NEW_PHOTOS)
        } else {
            watch(context, ExistingWorkPolicy.KEEP)
        }
        // Photos of a card, or those that the user has picked, may still wait for the server.
        if (networks(context).isEmpty()) {
            for (name in listOf(RUN, MOBILE, REGULAR)) work.cancelUniqueWork(name)
            BackupTransfer.cancel(context)
            return
        }
        work.enqueueUniquePeriodicWork(
            REGULAR,
            ExistingPeriodicWorkPolicy.UPDATE,
            PeriodicWorkRequestBuilder<StartWorker>(6, TimeUnit.HOURS).build(),
        )
    }

    private fun networks(context: Context) = BackupFiles(context, BackupSettings(context)).networks(Server.saved(context))

    /**
     * Starts now, or as soon as the network allows it. A run keeps the condition that it was
     * planned with, so there are two: one for all files, and one for those that may use mobile data.
     */
    fun run(context: Context, policy: ExistingWorkPolicy = ExistingWorkPolicy.KEEP) {
        val networks = networks(context)
        // It still has the old settings, or the login of somebody else.
        if (policy == ExistingWorkPolicy.REPLACE) BackupTransfer.cancel(context)
        val work = WorkManager.getInstance(context)
        if (networks.isEmpty()) {
            for (name in listOf(RUN, MOBILE)) work.cancelUniqueWork(name)
            return
        }
        enqueue(context, RUN, policy)
        if (true in networks) enqueue(context, MOBILE, policy) else work.cancelUniqueWork(MOBILE)
    }

    /** Starts runs at once that would otherwise wait longer and longer for their turn. */
    fun runMissed(context: Context, names: Set<String>) {
        if (names.isEmpty()) return
        for (name in names) if (isNeeded(context, name)) enqueue(context, name, ExistingWorkPolicy.REPLACE)
    }

    private fun isNeeded(context: Context, name: String): Boolean {
        val networks = networks(context)
        return networks.isNotEmpty() && (name == RUN || true in networks)
    }

    /** The server was not there for a long time. */
    internal fun runAfterPause(context: Context, name: String) =
        ServerPause.plan(context, name, request(context, name)) { isNeeded(context, name) }

    /**
     * Somebody opens the app: what only waits for its next try begins now. What runs goes on. Waits
     * for WorkManager, so that who opens it twice does not start it twice.
     */
    @Synchronized
    internal fun endPauses(context: Context) {
        val work = WorkManager.getInstance(context)
        fun waits(name: String) = work.getWorkInfosForUniqueWork(name).get().any(ServerPause::waits)
        for (name in listOf(RUN, MOBILE)) {
            if (waits(name) && isNeeded(context, name)) enqueue(context, name, ExistingWorkPolicy.REPLACE).result.get()
        }
        if (waits(CardWorker.RUN)) CardWorker.start(context).result.get()
    }

    /** Not on the thread of the interface. */
    fun isOpened(context: Context) {
        thread(name = "backup-opened") {
            try {
                endPauses(context)
                Downloads.resume(context)
            } catch (error: Exception) {
                // The backup begins after its pause.
                Log.w("BackupSchedule", "Could not end the pause of the backup", error.forLog())
            }
        }
    }

    /** Returns once it is planned. */
    fun runWithWifi(context: Context) {
        enqueue(context, RUN, ExistingWorkPolicy.KEEP).result.get()
    }

    private fun enqueue(context: Context, name: String, policy: ExistingWorkPolicy): Operation =
        WorkManager.getInstance(context).enqueueUniqueWork(name, policy, request(context, name).build())

    private fun request(context: Context, name: String): OneTimeWorkRequest.Builder {
        val (request, network) = if (name == MOBILE) {
            OneTimeWorkRequestBuilder<MobileBackupWorker>() to WorkNetwork.ANY
        } else {
            OneTimeWorkRequestBuilder<BackupWorker>() to WorkNetwork.forAll(context)
        }
        return request.setConstraints(network.constraints())
    }

    /**
     * Work keeps the network that it was planned with: by an older version of the app, or before the
     * server had shown its key. What waits gets the one that counts now, and stays the same work. What
     * runs goes on, and has it from its next run on. Waits for WorkManager.
     *
     * The new request knows nothing of [ServerPause]. So work that was planned after such a pause begins
     * at once, or as soon as the run before it has ended, and counts its tries from the start. A pause
     * of WorkManager itself goes on.
     */
    internal fun giveNetwork(context: Context) {
        // Before that, both conditions are the same.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return
        val work = WorkManager.getInstance(context)
        fun follow(name: String, network: WorkNetwork, request: () -> OneTimeWorkRequest.Builder) {
            val constraints = network.constraints()
            for (info in work.getWorkInfosForUniqueWork(name).get()) {
                // A card that needs no network, or work that has it already.
                val waits = info.constraints.requiredNetworkType == NetworkType.UNMETERED ||
                    info.constraints.requiredNetworkRequest != null
                val same = (info.constraints.requiredNetworkRequest == null) == (constraints.requiredNetworkRequest == null)
                if (info.state.isFinished || !waits || same) continue
                work.updateWork(request().setId(info.id).setConstraints(constraints).build()).get()
            }
        }
        follow(RUN, WorkNetwork.forAll(context)) { OneTimeWorkRequestBuilder<BackupWorker>() }
        follow(CardWorker.RUN, WorkNetwork.FREE) { OneTimeWorkRequestBuilder<CardWorker>() }
    }

    private fun tryToGiveNetwork(context: Context) = try {
        giveNetwork(context)
    } catch (error: Exception) {
        // The next start of the app does it.
        Log.w("BackupSchedule", "Could not change the network of the backup", error.forLog())
        Unit
    }

    /** The server has just shown its key. Not on the thread that waits for its answer. */
    fun followNetwork(context: Context) {
        thread(name = "backup-network") { tryToGiveNetwork(context) }
    }

    /** Not on the thread of the interface, as it waits for WorkManager. */
    fun catchUp(context: Context) {
        val settings = BackupSettings(context)
        tryToGiveNetwork(context)
        try {
            CatchUp(
                enabled = settings::enabled,
                // WorkManager does one thing after the other. So its cleaning up is over after that.
                watch = { watch(context, ExistingWorkPolicy.KEEP).result.get() },
                newest = PhoneMedia(context)::newest,
                seen = settings::gallerySeen,
                // A login starts a run by itself.
                waitsForUser = { settings.problem in listOf(Conditions.SIGNED_OUT, Conditions.OTHER_ACCOUNT) },
                run = { run(context) },
            ).afterStart()
        } catch (error: Exception) {
            // Otherwise the app could not be opened any more. Opening it starts a run as well.
            Log.w("BackupSchedule", "Could not look for new photos", error.forLog())
        }
    }

    fun watch(context: Context, policy: ExistingWorkPolicy): Operation {
        val constraints = Constraints.Builder()
            .addContentUriTrigger(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true)
            .addContentUriTrigger(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true)
            // Several photos in a row are one backup.
            .setTriggerContentUpdateDelay(30, TimeUnit.SECONDS)
            .setTriggerContentMaxDelay(5, TimeUnit.MINUTES)
            .build()
        return WorkManager.getInstance(context).enqueueUniqueWork(
            NEW_PHOTOS,
            policy,
            OneTimeWorkRequestBuilder<NewPhotosWorker>().setConstraints(constraints).build(),
        )
    }
}

/** Android runs it once after photos have changed, so it has to ask for the next time. */
class NewPhotosWorker(context: Context, parameters: WorkerParameters) : Worker(context, parameters) {
    override fun doWork(): Result {
        BackupSchedule.run(applicationContext)
        BackupSchedule.watch(applicationContext, ExistingWorkPolicy.APPEND_OR_REPLACE)
        return Result.success()
    }
}

/** In case Android did not tell about new photos, or the server was not there. */
class StartWorker(context: Context, parameters: WorkerParameters) : Worker(context, parameters) {
    override fun doWork(): Result {
        BackupSchedule.run(applicationContext)
        return Result.success()
    }
}
