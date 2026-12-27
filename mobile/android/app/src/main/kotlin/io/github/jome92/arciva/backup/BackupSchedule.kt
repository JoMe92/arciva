package io.github.jome92.arciva.backup

import android.content.Context
import android.provider.MediaStore
import android.util.Log
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.Operation
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import io.github.jome92.arciva.Server
import java.util.concurrent.TimeUnit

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
        val networks = networks(context)
        for (name in names) {
            if (networks.isNotEmpty() && (name == RUN || true in networks)) enqueue(context, name, ExistingWorkPolicy.REPLACE)
        }
    }

    /** Returns once it is planned. */
    fun runWithWifi(context: Context) {
        enqueue(context, RUN, ExistingWorkPolicy.KEEP).result.get()
    }

    private fun enqueue(context: Context, name: String, policy: ExistingWorkPolicy): Operation {
        val (request, network) = if (name == MOBILE) {
            OneTimeWorkRequestBuilder<MobileBackupWorker>() to NetworkType.CONNECTED
        } else {
            OneTimeWorkRequestBuilder<BackupWorker>() to NetworkType.UNMETERED
        }
        val constraints = Constraints.Builder().setRequiredNetworkType(network).build()
        return WorkManager.getInstance(context).enqueueUniqueWork(name, policy, request.setConstraints(constraints).build())
    }

    /** Not on the thread of the interface, as it waits for WorkManager. */
    fun catchUp(context: Context) {
        val settings = BackupSettings(context)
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
            Log.w("BackupSchedule", "Could not look for new photos", error)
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
