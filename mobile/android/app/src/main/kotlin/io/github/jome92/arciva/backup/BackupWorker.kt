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
) : LongWorker(
    context,
    parameters,
    R.string.backup_running,
    notificationId,
    if (mobile) WorkNetwork.ANY else WorkNetwork.forAll(context),
) {
    // WorkManager looks for this one.
    constructor(context: Context, parameters: WorkerParameters) : this(context, parameters, false)

    private val name = if (mobile) BackupSchedule.MOBILE else BackupSchedule.RUN

    override fun again() = BackupSchedule.runMissed(applicationContext, setOf(name))

    override fun afterPause() = BackupSchedule.runAfterPause(applicationContext, name)

    override fun doWork(): Result = keptRunning(::send)

    private fun send(): Result {
        val turn = BackupWork.turn
        // The other run starts this one again when it ends. If the app ends first, Android does.
        if (!turn.take(name, WAIT_MS, ::mustStop)) return Result.retry()
        try {
            val work = BackupWork(applicationContext, mobile, { mustStop || turn.isWanted }, ::showProgress)
            return when (work.run()) {
                BackupWork.End.LATER -> Result.retry()
                BackupWork.End.AWAY -> waitForServer()
                else -> Result.success()
            }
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
