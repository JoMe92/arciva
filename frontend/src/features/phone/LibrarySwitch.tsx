import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import ViewSegments from '../../components/ViewSegments'
import { t } from '../../shared/i18n'
import { canSwitchLibrary, isCloudPaused, needsServer, switchLibrary } from '../../shared/native'
import { keepBeforeSwitch } from '../../shared/saving/outbox'

/** Phone and Cloud have separate pages, libraries and permissions. Neither needs a logout. */
export default function LibrarySwitch({
  atLogin = false,
  albums = false,
}: {
  atLogin?: boolean
  albums?: boolean
}) {
  // The phone checks the saved choice before opening its first page.
  const [available, setAvailable] = useState(isCloudPaused)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (available) return
    let active = true
    void canSwitchLibrary().then((possible) => {
      if (active && possible) setAvailable(true)
    })
    return () => {
      active = false
    }
  }, [available])
  if (!available || (atLogin && needsServer())) return null

  const phone = needsServer()
  const change = async (toPhone: boolean) => {
    if (busy || toPhone === phone) return
    setBusy(true)
    setError(null)
    try {
      await keepBeforeSwitch()
    } catch {
      setError(t('Could not save your changes on this phone.'))
      setBusy(false)
      return
    }
    try {
      await switchLibrary(toPhone)
    } catch {
      setError(t('Could not switch libraries. Try again.'))
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-2 py-1">
      {busy ? (
        <p role="status" className="flex min-h-control items-center text-footnote">
          {phone ? t('Opening the cloud…') : t('Opening phone photos…')}
        </p>
      ) : atLogin ? (
        <button type="button" className="btn btn--secondary" onClick={() => void change(true)}>
          {t('Open phone photos')}
        </button>
      ) : (
        <>
          <ViewSegments
            label={t('Photo library')}
            value={phone ? 'phone' : 'cloud'}
            options={[
              { value: 'phone', label: t('Phone') },
              { value: 'cloud', label: t('Cloud') },
            ]}
            onChange={(source) => void change(source === 'phone')}
          />
          {phone ? (
            <span className="max-w-fit flex-1 text-center text-footnote text-text-muted">
              {t('Cloud paused')}
            </span>
          ) : null}
          {phone && albums ? (
            <Link to="/this-phone" className="btn btn--plain btn--compact">
              {t('Albums')}
            </Link>
          ) : null}
        </>
      )}
      {error ? (
        <p role="alert" className="field-error basis-full text-center">
          {error}
        </p>
      ) : null}
    </div>
  )
}
