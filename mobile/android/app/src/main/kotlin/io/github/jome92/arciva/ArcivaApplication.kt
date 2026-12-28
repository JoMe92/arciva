package io.github.jome92.arciva

import android.app.Application
import io.github.jome92.arciva.backup.BackupSchedule
import io.github.jome92.arciva.download.Downloads
import kotlin.concurrent.thread

class ArcivaApplication : Application() {
    /** Also runs if Android starts the app in the background, such as for a new photo. */
    override fun onCreate() {
        super.onCreate()
        OldCookies.cleanOnce(this)
        thread(name = "backup-catch-up") {
            Downloads.takeOver(this)
            BackupSchedule.catchUp(this)
        }
    }
}
