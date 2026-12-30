import { t } from './i18n'
import { settingsToMove } from './movedSettings'
import { callNative } from './native'
import { sendNow } from './saving/outbox'

export type ConnectionError = { address?: string; form?: string }

/** ServerPlugin on Android and ServerFinder on iOS report the same address checks in English. */
export function connectionError(reason: unknown): ConnectionError {
  const message = reason instanceof Error ? reason.message : ''
  switch (message) {
    case 'This is no address of a server.':
      return { address: t('Enter a valid server address, such as photos.example.com.') }
    case 'There is a server, but no Arciva at this address.':
      return { address: t('Arciva is not at this address. Check the address in a browser.') }
    case 'No server answers at this address. Is this device in the same network?':
      return {
        address: t(
          'No server answers at this address. Check the address and your network connection.'
        ),
      }
    case 'The certificate of this server is not trusted. Install it on this device first.':
      return {
        address: t(
          'This device does not trust the server certificate. Check the address and certificate with the server owner.'
        ),
      }
    case 'This app works only on this phone.':
      return { form: t('This app works only on this phone.') }
    default:
      return { form: message || t('That did not work.') }
  }
}

/**
 * Afterwards, the app opens again with the address of the server. What the page still keeps would
 * stay at the old address, so all of it has to be in the library first.
 */
export async function connectServer(address: string) {
  if (!(await sendNow()))
    throw new Error(t('Not every change is saved on this phone yet. Try again in a moment.'))
  await callNative<void>('ArcivaServer', 'connect', {
    address,
    settings: settingsToMove(),
  })
}
