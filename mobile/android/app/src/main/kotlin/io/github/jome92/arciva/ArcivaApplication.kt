package io.github.jome92.arciva

import android.app.Application
import io.github.jome92.arciva.backup.BackupSchedule
import kotlin.concurrent.thread

class ArcivaApplication : Application() {
    /** Also runs if Android starts the app in the background, such as for a new photo. */
    override fun onCreate() {
        super.onCreate()
        thread(name = "backup-catch-up") { BackupSchedule.catchUp(this) }
    }
}
