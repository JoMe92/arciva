import { t } from './i18n'
import { settingsToMove } from './movedSettings'
import { callNative } from './native'
import { sendNow } from './saving/outbox'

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
