import React from 'react'
import ReactDOM from 'react-dom/client'
import { showFirstPage } from './app/firstPage'
import { sharedToken } from './app/pages'
import { announceNewVersion } from './shared/newVersion'
import { applyPhotoGround } from './shared/photoGround'
import { ThemeProvider } from './shared/theme'
import { listenForBack } from './shared/back'
import { addSharing, isNative } from './shared/native'

applyPhotoGround()
addSharing()
listenForBack()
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

showFirstPage((page) =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ThemeProvider>{page}</ThemeProvider>
    </React.StrictMode>
  )
)
