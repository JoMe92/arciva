import { useEffect, useState } from 'react'
import { installApp, useCanInstall } from '../shared/installApp'
import { t } from '../shared/i18n'

const IOS_PROMPT_TEXT = t(
  'To install Arciva on iOS, open the Share menu in Safari and pick “Add to Home Screen”.'
)

const IOS_HINT_KEY = 'arciva-ios-hint-dismissed'
const HINT_KEY = 'arciva-install-hint-dismissed'

function useIsIosStandalone(): [boolean, boolean] {
  const detectIos = () => {
    if (typeof window === 'undefined') return false
    const ua = window.navigator.userAgent.toLowerCase()
    return /iphone|ipad|ipod/.test(ua)
  }

  const detectStandalone = () => {
    if (typeof window === 'undefined') return false
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ||
      false
    )
  }

  const [isIos] = useState(detectIos)
  const [isStandalone, setIsStandalone] = useState(detectStandalone)

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)')
    const listener = (event: MediaQueryListEvent) => setIsStandalone(event.matches)
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', listener)
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(listener)
    }
    return () => {
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', listener)
      } else if (typeof mediaQuery.removeListener === 'function') {
        mediaQuery.removeListener(listener)
      }
    }
  }, [])

  return [isIos, isStandalone]
}

/** Offers to install Arciva, until the user says no. After that, the settings still do. */
export default function PwaInstallPrompt() {
  const canInstall = useCanInstall()
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(HINT_KEY) !== null)
  const [iosHintDismissed, setIosHintDismissed] = useState(
    () => localStorage.getItem(IOS_HINT_KEY) !== null
  )
  const [isIos, isStandalone] = useIsIosStandalone()
  const promptVisible = canInstall && !dismissed
  const shouldShowIosHint = isIos && !isStandalone && !iosHintDismissed

  if (!promptVisible && !shouldShowIosHint) {
    return null
  }

  return (
    <div className="install-hint beside-agent" role="status" aria-live="polite">
      {promptVisible && (
        <div className="install-hint__card">
          <div>
            <p className="install-hint__title">{t('Install Arciva')}</p>
            <p className="install-hint__body">
              {t('Add Arciva to your home screen for fullscreen access and offline caching.')}
            </p>
          </div>
          <div className="install-hint__actions">
            <button
              type="button"
              className="install-hint__dismiss"
              onClick={() => {
                localStorage.setItem(HINT_KEY, '1')
                setDismissed(true)
              }}
            >
              {t('Not now')}
            </button>
            <button type="button" className="install-hint__cta" onClick={() => void installApp()}>
              {t('Install')}
            </button>
          </div>
        </div>
      )}

      {shouldShowIosHint && (
        <div className="install-hint__card install-hint__card--info">
          <div>
            <p className="install-hint__title">{t('Install on iOS')}</p>
            <p className="install-hint__body">{IOS_PROMPT_TEXT}</p>
          </div>
          <button
            type="button"
            className="install-hint__dismiss"
            onClick={() => {
              localStorage.setItem(IOS_HINT_KEY, '1')
              setIosHintDismissed(true)
            }}
          >
            {t('Got it')}
          </button>
        </div>
      )}
    </div>
  )
}
