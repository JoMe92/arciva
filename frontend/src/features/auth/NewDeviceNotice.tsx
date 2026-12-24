import { useState } from 'react'
import { devicesSeen } from '../../shared/api/auth'
import { useAuth } from './AuthContext'

/** Tells once about a login from a device that was never used before. */
export default function NewDeviceNotice() {
  const { user, noteChange } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const count = user?.new_devices ?? 0
  if (!count) return null
  const dismiss = () =>
    devicesSeen().then(
      () => noteChange({ new_devices: 0 }),
      (reason: Error) => setError(reason.message)
    )
  return (
    <div
      role="alert"
      className="safe-x fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-[75] mx-auto max-w-md space-y-3 rounded-2xl border border-border bg-surface p-4 text-text shadow-xl"
    >
      <p className="text-body">
        <strong className="block">
          {count === 1 ? 'New device logged in' : `${count} new devices logged in`}
        </strong>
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
