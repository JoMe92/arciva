import { t } from '../../shared/i18n'
import type { MobileDataReason } from '../../shared/offline'

/** Why pictures and large files do not cross the network by themselves. */
export function whyHeldBack(reason: MobileDataReason | null) {
  if (reason === 'month') return t('The mobile data of this month is used up.')
  if (reason === 'saver') return t('The Data Saver of Android is on.')
  return t('Pictures are not loaded with mobile data.')
}
