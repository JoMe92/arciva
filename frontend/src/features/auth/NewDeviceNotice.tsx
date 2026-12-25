import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { PageNotice } from '../../components/PageNotices'
import { devicesSeen } from '../../shared/api/auth'
import { useAuth } from './AuthContext'
import Devices from './Devices'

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
  const [looking, setLooking] = useState(false)
  // Whoever is not sure can close it without an answer. The next visit asks again.
  const [later, setLater] = useState(false)
  const stopLooking = useCallback(() => setLooking(false), [])
  if (looking)
    return createPortal(
      <ModalShell title="Devices" primaryLabel="Done" onPrimary={stopLooking} onClose={stopLooking}>
        <Devices titled={false} />
      </ModalShell>,
      document.body
    )
  const count = user?.new_devices ?? 0
  const news = (user?.login_changes ?? []).flatMap((kind) => CHANGES[kind] ?? [])
  if (count) news.unshift(count === 1 ? 'New device logged in' : `${count} new devices logged in`)
  if (!news.length || later) return null
  const dismiss = () =>
    devicesSeen().then(
      () => noteChange({ new_devices: 0, login_changes: [] }),
      (reason: Error) => setError(reason.message)
    )
  return (
    <PageNotice
      urgent
      title={news[0]}
      closeLabel="Ask me later"
      onClose={() => setLater(true)}
      actions={
        <>
          <button
            type="button"
            onClick={() => setLooking(true)}
            className="btn btn--secondary btn--compact"
          >
            Look at the devices
          </button>
          <button
            type="button"
            onClick={() => void dismiss()}
            className="btn btn--primary btn--compact"
          >
            That was me
          </button>
        </>
      }
    >
      {news.slice(1).map((text) => (
        <span key={text} className="block">
          {text}.
        </span>
      ))}
      Was that you? If not, log it out and change your password.
      {error ? <p className="field-error">{error}</p> : null}
    </PageNotice>
  )
}
