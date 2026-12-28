import CollageIcon from '../shared/icons/CollageIcon'
import LibraryIcon from '../shared/icons/LibraryIcon'
import LinkIcon from '../shared/icons/LinkIcon'
import MapIcon from '../shared/icons/MapIcon'
import PaletteIcon from '../shared/icons/PaletteIcon'
import PeopleIcon from '../shared/icons/PeopleIcon'
import SimilarIcon from '../shared/icons/SimilarIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { t } from '../shared/i18n'
import { canDo } from '../shared/library'

/** Everything that belongs to the library. The title of each page is its name here. */
const PAGES = [
  { to: '/library', label: t('All photos'), Icon: LibraryIcon, also: '/sort-out' },
  { to: '/map', label: t('Map'), Icon: MapIcon },
  { to: '/people', label: t('People and things'), Icon: PeopleIcon, also: '/where-else' },
  { to: '/similar', label: t('Similar photos'), Icon: SimilarIcon },
  { to: '/creations', label: t('Collages'), Icon: CollageIcon },
  { to: '/galleries', label: t('Shared galleries'), Icon: LinkIcon },
  { to: '/color-profiles', label: t('Color profiles'), Icon: PaletteIcon },
  { to: '/trash', label: t('Trash'), Icon: TrashIcon },
]

/** Of a phone without a server, only the photos themselves. */
export const LIBRARY_PAGES = canDo('server') ? PAGES : PAGES.slice(0, 1)

/** The page of the library that an address belongs to. */
export const libraryPageOf = (pathname: string) => {
  const first = pathname.replace(/^(\/[^/]+)\/.*/, '$1')
  return LIBRARY_PAGES.find(({ to, also }) => to === first || also === first)
}
