import React from 'react'
import App from './App'
import { startPage } from './pages'
import { startDownloads } from '../shared/downloads'
import { startLibrary } from '../shared/library'
import { startMobileData } from '../shared/mobileData'
import { canBeAlone, needsServer, phoneLibraryState, startAlone } from '../shared/native'

const ConnectServer = React.lazy(() => import('../pages/ConnectServer'))

/** With a server, or with the library of a phone that has none. */
function startApp() {
  // It answers the first requests as well.
  startLibrary()
  startMobileData()
  startDownloads()
  startPage(window.location.pathname)
  return <App />
}

/** With a server at once. Without one, only the app knows what the user wants. */
export function showFirstPage(show: (page: React.ReactElement) => void) {
  if (!needsServer()) return show(startApp())
  void phoneLibraryState().then((alone) =>
    show(
      alone ? (
        startApp()
      ) : (
        <React.Suspense fallback={<div className="app-screen" />}>
          <ConnectServer
            openPhone={
              alone === false && canBeAlone()
                ? async () => {
                    await startAlone()
                    show(startApp())
                  }
                : undefined
            }
          />
        </React.Suspense>
      )
    )
  )
}
