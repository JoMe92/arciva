import { count, t } from './i18n'
/** Names a smallest number of stars. */
export const ratingLabel = (stars: number) =>
  stars >= 5 ? t('5 stars') : count(stars, '{n} star and up', '{n} stars and up')
