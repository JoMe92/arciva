import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import App from './app/App'
import { sharedToken, startPage } from './app/pages'
import { announceNewVersion } from './shared/newVersion'
import { applyPhotoGround } from './shared/photoGround'
import { ThemeProvider, primeTheme } from './shared/theme'
import { listenForBack } from './shared/back'
import { addSharing, isNative, needsServer } from './shared/native'

const ConnectServer = React.lazy(() => import('./pages/ConnectServer'))

primeTheme()
applyPhotoGround()
addSharing()
listenForBack()
if (!needsServer()) startPage(window.location.pathname)

// The server only has the files of the new version. A page that this window opens for the
// first time after an update is missing, so the whole app is loaded again, but only once.
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('arciva:reloaded-at'))
  if (Date.now() - last < 60_000) return
  sessionStorage.setItem('arciva:reloaded-at', String(Date.now()))
  window.location.reload()
})

// Visitors of a shared gallery do not install the application, and the app for phones is installed.
if (!sharedToken(window.location.pathname) && !isNative()) {
  const shouldEnableSw =
    import.meta.env.PROD ||
    import.meta.env.ENABLE_PWA_DEV === 'true' ||
    import.meta.env.VITE_ENABLE_PWA_DEV === 'true'

  if (shouldEnableSw) {
    import(/* @vite-ignore */ 'virtual:pwa-register')
      .then(({ registerSW }) => {
        registerSW({
          immediate: true,
          // Without this, the page reloads by itself in the middle of somebody's work.
          onNeedReload: () => announceNewVersion(() => window.location.reload()),
          onOfflineReady() {
            console.info('Arciva is ready to work offline.')
          },
        })
      })
      .catch((error) => {
        console.warn('Failed to register service worker', error)
      })
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      {needsServer() ? (
        <React.Suspense fallback={<div className="app-screen" />}>
          <ConnectServer />
        </React.Suspense>
      ) : (
        <App />
      )}
    </ThemeProvider>
  </React.StrictMode>
)
