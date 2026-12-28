import './index.css'
import { loadTexts } from './shared/i18n'
import { LANGUAGE } from './shared/language'
import { primeTheme } from './shared/theme'
import { reloadOnce } from './shared/api/server'
import { takeWindowKey } from './shared/windowKey'

primeTheme()
takeWindowKey()

// The server only has the files of the new version. A page that this window opens for the
// first time after an update is missing, so the whole app is loaded again, but only once.
// Without a connection the app would be gone then, so whoever needs the file waits for it instead.
window.addEventListener('vite:preloadError', () => void reloadOnce())

// Many texts are constants outside of components, so the translation has to be there first.
const start = () => import('./start')
void (LANGUAGE === 'en' ? start() : loadTexts().then(start))
