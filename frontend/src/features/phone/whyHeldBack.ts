import { t } from '../../shared/i18n'
import type { MobileDataReason } from '../../shared/offline'

/** Why pictures and large files do not cross the network by themselves. */
export function whyHeldBack(
  reason: MobileDataReason | null,
  what: 'pictures' | 'files' = 'pictures'
) {
  if (reason === 'month') return t('The mobile data of this month is used up.')
  if (reason === 'saver') return t('The Data Saver of Android is on.')
  if (reason === 'choice') return t('You have chosen to use no mobile data.')
  if (reason === 'unknown') return t('It may be more than what you want to use.')
  return what === 'files'
    ? t('This phone is on mobile data.')
    : t('Pictures are not loaded with mobile data.')
}
