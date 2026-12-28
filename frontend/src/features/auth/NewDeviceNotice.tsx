import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { PageNotice } from '../../components/PageNotices'
import { devicesSeen } from '../../shared/api/auth'
import { useAuth } from './AuthContext'
import Devices from './Devices'
import { useAccountNews } from './useAccountNews'
import { t } from '../../shared/i18n'

const CHANGES: Record<string, string> = {
  password_changed: t('Your password was changed'),
  password_reset: t('The owner has set a new password for you'),
  recovery_code_used: t('Somebody logged in with a recovery code'),
  second_factor_off: t('The second factor was turned off'),
}

/** Tells once about a login from a new device, and about changes on other devices. */
export default function NewDeviceNotice() {
  const { user, noteChange } = useAuth()
  useAccountNews()
  const [error, setError] = useState<string | null>(null)
  const [looking, setLooking] = useState(false)
  // Whoever is not sure can close it without an answer. The next visit asks again, and
  // something newer is shown in any case.
  const [later, setLater] = useState('')
  const stopLooking = useCallback(() => setLooking(false), [])
  if (looking)
    return createPortal(
      <ModalShell title={t('Devices')} onClose={stopLooking} done>
        <Devices titled={false} />
      </ModalShell>,
      document.body
    )
  const count = user?.new_devices ?? 0
  const news = (user?.login_changes ?? []).flatMap((kind) => CHANGES[kind] ?? [])
  if (count)
    news.unshift(
      count === 1 ? t('New device logged in') : t('{count} new devices logged in', { count })
    )
  const all = news.join()
  if (!news.length || later === all) return null
  const dismiss = () =>
    devicesSeen().then(
      () => noteChange({ new_devices: 0, login_changes: [] }),
      (reason: Error) => setError(reason.message)
    )
  return (
    <PageNotice
      urgent
      title={news[0]}
      closeLabel={t('Ask me later')}
      onClose={() => setLater(all)}
      actions={
        <>
          <button
            type="button"
            onClick={() => setLooking(true)}
            className="btn btn--plain btn--compact"
          >
            {t('Look at the devices')}
          </button>
          <button
            type="button"
            onClick={() => void dismiss()}
            className="btn btn--secondary btn--compact"
          >
            {t('That was me')}
          </button>
        </>
      }
    >
      {news.slice(1).map((text) => (
        <span key={text} className="block">
          {text}.
        </span>
      ))}
      {t('Was that you? If not, log it out and change your password.')}
      {error ? <p className="field-error">{error}</p> : null}
    </PageNotice>
  )
}
