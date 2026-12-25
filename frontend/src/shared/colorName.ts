import { t } from './i18n'

const NAMES: Record<string, string> = {
  Any: t('Any'),
  None: t('None'),
  Red: t('Red'),
  Yellow: t('Yellow'),
  Green: t('Green'),
  Blue: t('Blue'),
  Purple: t('Purple'),
}

/** A color label as the user reads it. The server and the filters know the English word. */
export const colorName = (label: string) => NAMES[label] ?? label
