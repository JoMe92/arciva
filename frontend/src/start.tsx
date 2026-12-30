import React from 'react'
import ReactDOM from 'react-dom/client'
import { showFirstPage } from './app/firstPage'
import { announceNewVersion } from './shared/newVersion'
import { applyPhotoGround } from './shared/photoGround'
import { ThemeProvider } from './shared/theme'
import { listenForBack } from './shared/back'
import { addSharing, isNative } from './shared/native'

applyPhotoGround()
addSharing()
listenForBack()
// The app for phones is installed already.
if (!isNative()) {
  const shouldEnableSw =
    import.meta.env.PROD ||
    import.meta.env.ENABLE_PWA_DEV === 'true' ||
    import.meta.env.VITE_ENABLE_PWA_DEV === 'true'

  if (shouldEnableSw) {
    import(/* @vite-ignore */ 'virtual:pwa-register')
      .then(({ registerSW }) => {
        registerSW({
          immediate: true,
          onRegisteredSW: (_, registration) => {
            if (registration) {
              window.setInterval(() => {
                void registration.update().catch(() => undefined)
              }, 24 * 60 * 60 * 1000)
            }
          },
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

// The Android welcome page and the library that follows it share the same root.
const root = ReactDOM.createRoot(document.getElementById('root')!)
showFirstPage((page) =>
  root.render(
    <React.StrictMode>
      <ThemeProvider>{page}</ThemeProvider>
    </React.StrictMode>
  )
)
