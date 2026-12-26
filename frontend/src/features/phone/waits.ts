import type { BackupRule, WaitsFor } from '../../shared/backup'
import { t } from '../../shared/i18n'

const TEXTS: Partial<Record<string, string>> = {
  wifi: t('Waits for Wi-Fi'),
  server: t('Waits for the server'),
  permission: t('Waits until Arciva may see the photos'),
  'other-account': t('Waits for another account'),
  'signed-out': t('Waits until you log in'),
  'other-server': t('Waits for your server'),
  month: t('Waits for the next month'),
  'not-connected': t('Not connected'),
}

/** A newer app may have reasons that this interface does not know. */
export const waitsText = (reason: WaitsFor) => TEXTS[reason] ?? t('Waits')

/** What a rule is called: its project, or that it only backs up. */
export const ruleTitle = ({ title, project }: Pick<BackupRule, 'title' | 'project'>) =>
  project ? (title ?? t('A project')) : t('Only back up')
