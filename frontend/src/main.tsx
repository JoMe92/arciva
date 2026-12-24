import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import App from './app/App'
import { sharedToken, startPage } from './app/pages'
import { ThemeProvider, primeTheme } from './shared/theme'
import { addSharing, isNative, needsServer } from './shared/native'

const ConnectServer = React.lazy(() => import('./pages/ConnectServer'))

primeTheme()
addSharing()
if (!needsServer()) startPage(window.location.pathname)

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
