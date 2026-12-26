import './index.css'
import { loadTexts } from './shared/i18n'
import { LANGUAGE } from './shared/language'
import { primeTheme } from './shared/theme'
import { takeWindowKey } from './shared/windowFolder'

primeTheme()
takeWindowKey()

// The server only has the files of the new version. A page that this window opens for the
// first time after an update is missing, so the whole app is loaded again, but only once.
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('arciva:reloaded-at'))
  if (Date.now() - last < 60_000) return
  sessionStorage.setItem('arciva:reloaded-at', String(Date.now()))
  window.location.reload()
})

// Many texts are constants outside of components, so the translation has to be there first.
const start = () => import('./start')
void (LANGUAGE === 'en' ? start() : loadTexts().then(start))
