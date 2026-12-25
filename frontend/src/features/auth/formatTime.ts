import { LOCALE } from '../../shared/language'

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString(LOCALE, { dateStyle: 'medium', timeStyle: 'short' })
