import { useEffect, useState } from 'react'
import { disconnectServer, isNative, serverOrigin, wasAlone } from '../../shared/native'
import { t } from '../../shared/i18n'

/** In the app for phones, the way to another server while nobody is logged in. */
export default function ChangeServer() {
  // Then its library is what comes next, and another server is chosen there.
  const [leadsBack, setLeadsBack] = useState(false)
  useEffect(() => {
    let active = true
    if (isNative()) void wasAlone().then((before) => active && setLeadsBack(before))
    return () => {
      active = false
    }
  }, [])
  if (!isNative()) return null
  const { host } = new URL(serverOrigin())
  return (
    <button
      type="button"
      onClick={() => void disconnectServer()}
      className="inline-flex min-h-11 w-full items-center justify-center text-center [overflow-wrap:anywhere] text-[13px] text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]"
    >
      {leadsBack
        ? t('{host} · Back to this phone without a server', { host })
        : t('{host} · Change server', { host })}
    </button>
  )
}
