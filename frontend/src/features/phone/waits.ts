import type { BackupRule, WaitsFor } from '../../shared/backup'
import { t } from '../../shared/i18n'
import { needsServer } from '../../shared/native'

const TEXTS: Partial<Record<string, string>> = {
  wifi: t('Waits for Wi-Fi'),
  server: t('Waits for the server'),
  permission: t('Waits until Arciva may see the photos'),
  'other-account': t('Waits for another account'),
  'signed-out': t('Waits until you log in'),
  'other-server': t('Waits for your server'),
  month: t('Waits for the next month'),
  'no-library': t('Waits for the library of this phone'),
  'not-connected': t('Not connected'),
  'no-internet': t('Waits for Wi-Fi with internet'),
  'unknown-server': t('Waits for Wi-Fi with internet'),
  'wifi-not-used': t('Waits, as Android does not use this Wi-Fi'),
}

const HINTS: Partial<Record<string, string>> = {
  'no-internet': t('Android finds no internet in this Wi-Fi. The backup begins when it does.'),
  'unknown-server': t(
    'Android finds no internet in this Wi-Fi. Update Arciva on your server, so that the app can recognise it.'
  ),
  'wifi-not-used': t(
    'Android finds no internet in this Wi-Fi and uses mobile data. If your server is here, choose to stay connected in the Wi-Fi settings.'
  ),
}

/** A newer app may have reasons that this interface does not know. */
export const waitsText = (reason: WaitsFor) => TEXTS[reason] ?? t('Waits')

/** What the user can do, if the network is the reason. */
export const waitsHint = (reason: WaitsFor | null) => (reason ? HINTS[reason] : undefined)

/** What a rule is called: its project, or that it only backs up. Without a server, the app has a project. */
export const ruleTitle = ({ title, project }: Pick<BackupRule, 'title' | 'project'>) => {
  if (project) return title ?? t('A project')
  return needsServer() ? t('Phone photos') : t('Only back up')
}
