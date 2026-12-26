import { useSyncExternalStore } from 'react'

type InstallOffer = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/* The browser offers to install the page once, long before anybody opens the settings. */
let offer: InstallOffer | null = null
const listeners = new Set<() => void>()

function setOffer(next: InstallOffer | null) {
  offer = next
  listeners.forEach((listener) => listener())
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  setOffer(event as InstallOffer)
})
window.addEventListener('appinstalled', () => setOffer(null))

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether this browser can install Arciva now. */
export const useCanInstall = () => useSyncExternalStore(subscribe, () => offer !== null)

/** Shows the question of the browser. It can be asked only once. */
export async function installApp() {
  const current = offer
  setOffer(null)
  await current?.prompt()
}
