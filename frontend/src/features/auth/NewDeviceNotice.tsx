import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { PageNotice } from '../../components/PageNotices'
import { devicesSeen } from '../../shared/api/auth'
import { useAuth } from './AuthContext'
import Devices from './Devices'

/** Tells about a login from a device that was never used before, until somebody has looked. */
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
  if (!count || later) return null
  const dismiss = () =>
    devicesSeen().then(
      () => noteChange({ new_devices: 0 }),
      (reason: Error) => setError(reason.message)
    )
  return (
    <PageNotice
      urgent
      title={count === 1 ? 'New device logged in' : `${count} new devices logged in`}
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
      Was that you? If not, log it out and change your password.
      {error ? <p className="field-error">{error}</p> : null}
    </PageNotice>
  )
}
