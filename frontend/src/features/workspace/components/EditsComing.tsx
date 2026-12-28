import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'

/** Most photos are drawn before anybody could read a message about it. */
const PATIENCE_MS = 1000

/** Says that the photo on the screen does not have its edits yet. */
export function EditsComing() {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), PATIENCE_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <p
      role="status"
      className={`pointer-events-none absolute bottom-4 left-1/2 max-w-full -translate-x-1/2 ${
        late ? 'badge badge--photo' : ''
      }`}
    >
      {late ? t('Your edits will show in a moment…') : null}
    </p>
  )
}
