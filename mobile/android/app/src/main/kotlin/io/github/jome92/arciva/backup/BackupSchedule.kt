package io.github.jome92.arciva.backup

import android.content.Context
import android.provider.MediaStore
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.util.concurrent.TimeUnit

/** When the backup runs: after new photos, a few times a day, and if the user asks for it. */
object BackupSchedule {
    const val RUN = "backup"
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
        // Photos of a card may still wait for the server.
        if (!settings.enabled && settings.imports.isEmpty()) {
            for (name in listOf(RUN, REGULAR)) work.cancelUniqueWork(name)
            return
        }
        work.enqueueUniquePeriodicWork(
            REGULAR,
            ExistingPeriodicWorkPolicy.UPDATE,
            PeriodicWorkRequestBuilder<StartWorker>(6, TimeUnit.HOURS).build(),
        )
    }

    /** Starts now, or as soon as the network allows it. */
    fun run(context: Context, tryAgain: Boolean = false, policy: ExistingWorkPolicy = ExistingWorkPolicy.KEEP) {
        val settings = BackupSettings(context)
        if (!settings.enabled && settings.imports.isEmpty()) return
        val network = if (settings.mobileData) NetworkType.CONNECTED else NetworkType.UNMETERED
        WorkManager.getInstance(context).enqueueUniqueWork(
            RUN,
            policy,
            OneTimeWorkRequestBuilder<BackupWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(network).build())
                .setInputData(workDataOf(BackupWorker.TRY_AGAIN to tryAgain))
                .build(),
        )
    }

    fun watch(context: Context, policy: ExistingWorkPolicy) {
        val constraints = Constraints.Builder()
            .addContentUriTrigger(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true)
            .addContentUriTrigger(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true)
            // Several photos in a row are one backup.
            .setTriggerContentUpdateDelay(30, TimeUnit.SECONDS)
            .setTriggerContentMaxDelay(5, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(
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
