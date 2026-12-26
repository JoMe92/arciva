package io.github.jome92.arciva.backup

import android.content.Context
import androidx.work.WorkerParameters
import io.github.jome92.arciva.R

/** Sends the photos that the server does not have yet, also while the app is closed. */
open class BackupWorker(
    context: Context,
    parameters: WorkerParameters,
    private val mobile: Boolean = false,
    notificationId: Int = 1,
) : LongWorker(context, parameters, R.string.backup_running, notificationId) {
    // WorkManager looks for this one.
    constructor(context: Context, parameters: WorkerParameters) : this(context, parameters, false)

    override fun doWork(): Result {
        val turn = BackupWork.turn
        // The other run starts this one again when it ends. If the app ends first, Android does.
        if (!turn.take(if (mobile) BackupSchedule.MOBILE else BackupSchedule.RUN, WAIT_MS, ::isStopped)) return Result.retry()
        try {
            val work = BackupWork(applicationContext, mobile, { isStopped || turn.isWanted }, ::showProgress)
            val end = keptRunning(work::run)
            return if (end == BackupWork.End.LATER) Result.retry() else Result.success()
        } finally {
            BackupSchedule.runMissed(applicationContext, turn.leave())
        }
    }

    private companion object {
        const val WAIT_MS = 10_000L
    }
}

/** On any network, only what the user allows to be sent with mobile data. */
class MobileBackupWorker(context: Context, parameters: WorkerParameters) :
    BackupWorker(context, parameters, mobile = true, notificationId = 3)
