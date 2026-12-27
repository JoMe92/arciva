package io.github.jome92.arciva.lock

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK
import android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.annotation.RequiresApi
import androidx.core.content.edit
import androidx.core.view.ViewCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import io.github.jome92.arciva.R

/**
 * Hides the photos until somebody has shown the fingerprint, the face or the code of the phone.
 * It protects from others who hold the unlocked phone. The files themselves are protected by
 * the encryption of Android.
 */
class AppLock(private val activity: ComponentActivity, private val page: View) : DefaultLifecycleObserver {
    private val question = activity.registerForActivityResult(StartActivityForResult()) { result ->
        answer(result.resultCode == Activity.RESULT_OK)
    }
    private var cover: View? = null
    private var onAnswer: ((Boolean) -> Unit)? = null

    /** After the user has refused, the app only asks again if they want it. */
    private var hasAsked = false

    init {
        activity.lifecycle.addObserver(this)
        hideFromOverview()
    }

    val isLocked get() = cover != null

    /** Without a code, a phone has nothing to ask for. */
    val isPossible get() = activity.getSystemService(KeyguardManager::class.java).isDeviceSecure
    val isOn get() = isWanted(activity) && isPossible

    /** Whoever holds the phone cannot simply turn it off. */
    fun change(on: Boolean, onDone: (Boolean) -> Unit) = ask { allowed ->
        if (allowed) {
            settings(activity).edit(commit = true) { putBoolean(KEY, on) }
            hideFromOverview()
        }
        onDone(allowed)
    }

    override fun onStart(owner: LifecycleOwner) {
        if (isOn && state.isLocked()) hide() else show()
        state.comeBack()
    }

    override fun onResume(owner: LifecycleOwner) {
        if (cover != null && !hasAsked) unlock()
    }

    override fun onStop(owner: LifecycleOwner) {
        state.leave()
        // The question itself can be a page of the system.
        if (onAnswer == null) hasAsked = false
    }

    private fun unlock() {
        hasAsked = true
        ask { allowed -> if (allowed) show() }
    }

    private fun hide() {
        if (cover != null) return
        // Also for the keyboard and for screen readers.
        page.visibility = View.INVISIBLE
        val content = activity.findViewById<ViewGroup>(android.R.id.content)
        cover = activity.layoutInflater.inflate(R.layout.lock, content, false).also {
            it.findViewById<View>(R.id.unlock).setOnClickListener { unlock() }
            ViewCompat.setAccessibilityPaneTitle(it, activity.getString(R.string.lock_title))
            content.addView(it)
        }
    }

    private fun show() {
        cover?.let { (it.parent as ViewGroup).removeView(it) }
        cover = null
        page.visibility = View.VISIBLE
    }

    private fun answer(allowed: Boolean) {
        if (allowed) state.unlock()
        val waiting = onAnswer
        onAnswer = null
        waiting?.invoke(allowed)
    }

    private fun ask(onDone: (Boolean) -> Unit) {
        // Android refuses a question of a page that is gone, and that would end the whole app.
        if (activity.isDestroyed) return onDone(false)
        // Two questions at once would answer each other.
        if (onAnswer != null) return onDone(false)
        onAnswer = onDone
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            askWithFingerprint()
        } else {
            // Older versions cannot offer the code in the same question. This page takes both.
            @Suppress("DEPRECATION")
            val page = activity.getSystemService(KeyguardManager::class.java)
                .createConfirmDeviceCredentialIntent(activity.getString(R.string.lock_title), null)
            if (page == null) answer(true) else question.launch(page)
        }
    }

    @RequiresApi(Build.VERSION_CODES.R)
    private fun askWithFingerprint() {
        BiometricPrompt.Builder(activity)
            .setTitle(activity.getString(R.string.lock_title))
            .setAllowedAuthenticators(BIOMETRIC_WEAK or DEVICE_CREDENTIAL)
            .setConfirmationRequired(false)
            .build()
            .authenticate(
                CancellationSignal(),
                activity.mainExecutor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = answer(true)

                    override fun onAuthenticationError(code: Int, message: CharSequence) = answer(false)
                },
            )
    }

    /** The overview of open apps would show the last photo to everybody. */
    private fun hideFromOverview() {
        val hidden = isWanted(activity)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            activity.setRecentsScreenshotEnabled(!hidden)
        } else {
            // This also forbids screenshots. Older versions know nothing else.
            val flag = WindowManager.LayoutParams.FLAG_SECURE
            if (hidden) activity.window.addFlags(flag) else activity.window.clearFlags(flag)
        }
    }

    companion object {
        private const val KEY = "on"
        private val state = LockState(SystemClock::elapsedRealtime)

        private fun settings(context: Context) = context.getSharedPreferences("lock", Context.MODE_PRIVATE)

        private fun isWanted(context: Context) = settings(context).getBoolean(KEY, false)
    }
}
