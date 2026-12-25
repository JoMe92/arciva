import { count } from './i18n'

/** "1 photo" or "1,234 photos". */
export const countPhotos = (number: number) => count(number, '{n} photo', '{n} photos')
export const countVideos = (number: number) => count(number, '{n} video', '{n} videos')
export const countPages = (number: number) => count(number, '{n} page', '{n} pages')
