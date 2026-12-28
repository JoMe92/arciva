import { disconnectServer, isNative, serverOrigin } from '../../shared/native'
import { t } from '../../shared/i18n'

/** In the app for phones, the way to another server while nobody is logged in. */
export default function ChangeServer() {
  if (!isNative()) return null
  return (
    <button
      type="button"
      onClick={() => void disconnectServer()}
      className="inline-flex min-h-11 w-full items-center justify-center break-all text-[13px] text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]"
    >
      {t('{host} · Change server', { host: new URL(serverOrigin()).host })}
    </button>
  )
}
