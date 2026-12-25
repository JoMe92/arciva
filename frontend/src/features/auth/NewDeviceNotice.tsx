import { useState } from 'react'
import { devicesSeen } from '../../shared/api/auth'
import { useAuth } from './AuthContext'

const CHANGES: Record<string, string> = {
  password_changed: 'Your password was changed',
  password_reset: 'The owner has set a new password for you',
  recovery_code_used: 'Somebody logged in with a recovery code',
  second_factor_off: 'The second factor was turned off',
}

/** Tells once about a login from a new device, and about changes on other devices. */
export default function NewDeviceNotice() {
  const { user, noteChange } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const count = user?.new_devices ?? 0
  const news = (user?.login_changes ?? []).flatMap((kind) => CHANGES[kind] ?? [])
  if (count) news.unshift(count === 1 ? 'New device logged in' : `${count} new devices logged in`)
  if (!news.length) return null
  const dismiss = () =>
    devicesSeen().then(
      () => noteChange({ new_devices: 0, login_changes: [] }),
      (reason: Error) => setError(reason.message)
    )
  return (
    <div
      role="alert"
      className="fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-[75] mx-auto max-w-md space-y-3 rounded-2xl border border-border bg-surface p-4 text-text shadow-xl"
    >
      <p className="text-body">
        {news.map((text) => (
          <strong key={text} className="block">
            {text}
          </strong>
        ))}
        Was that you? If not, look under <strong>Settings → Devices</strong>, log it out and change
        your password.
      </p>
      {error ? <p className="field-error">{error}</p> : null}
      <button type="button" onClick={() => void dismiss()} className="btn btn--primary">
        That was me
      </button>
    </div>
  )
}
