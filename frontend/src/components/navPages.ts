import { FolderIcon } from '../features/workspace/components/icons'
import CollageIcon from '../shared/icons/CollageIcon'
import LibraryIcon from '../shared/icons/LibraryIcon'
import LinkIcon from '../shared/icons/LinkIcon'
import MapIcon from '../shared/icons/MapIcon'
import PeopleIcon from '../shared/icons/PeopleIcon'
import SimilarIcon from '../shared/icons/SimilarIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { t } from '../shared/i18n'
import { canDo } from '../shared/library'

type Page = {
  to: string
  label: string
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>
  /** Other addresses that belong to the page. */
  also?: string[]
}

/** What is made in projects. The title of each page is its name here. */
export const PROJECT_PAGES: Page[] = [
  { to: '/', label: t('All projects'), Icon: FolderIcon },
  { to: '/creations', label: t('Collages, books and films'), Icon: CollageIcon },
]

/** Everything that shows the photos of the library. */
export const LIBRARY_PAGES: Page[] = [
  { to: '/library', label: t('All photos'), Icon: LibraryIcon, also: ['/sort-out', '/this-phone'] },
  { to: '/map', label: t('Map'), Icon: MapIcon },
  { to: '/people', label: t('People and things'), Icon: PeopleIcon, also: ['/where-else'] },
  { to: '/similar', label: t('Similar photos'), Icon: SimilarIcon },
  { to: '/galleries', label: t('Shared galleries'), Icon: LinkIcon },
  { to: '/trash', label: t('Trash'), Icon: TrashIcon },
]

/** Of a phone without a server, only the first page of each place: the photos and the projects. */
const offered = (pages: Page[]) => (canDo('server') ? pages : pages.slice(0, 1))

/** The places of the main navigation that have pages below them. */
const PLACES = [
  { place: '/', name: t('Projects'), back: t('Back to the projects'), pages: PROJECT_PAGES },
  { place: '/library', name: t('Library'), back: t('Back to the library'), pages: LIBRARY_PAGES },
]

/** The page that an address belongs to, with the place and the other pages of it. */
export const pagesAround = (pathname: string) => {
  const first = pathname.replace(/^(\/[^/]+)\/.*/, '$1')
  for (const place of PLACES) {
    const here = place.pages.find(({ to, also }) => to === first || also?.includes(first))
    if (here) return { ...place, pages: offered(place.pages), here }
  }
  return undefined
}

/** Pages that are opened from the settings, which are no place of the navigation. */
const SETTINGS_PAGES = ['/devices', '/switch']

export const isSettingsPage = (pathname: string) => SETTINGS_PAGES.includes(pathname)

/** Where the arrow of a phone leads: from every page that is no place itself. */
export const wayBack = (pathname: string) => {
  // The settings can be opened anywhere, so their pages lead to the start.
  const around = pagesAround(isSettingsPage(pathname) ? '/' : pathname)
  return around && around.place !== pathname ? { to: around.place, label: around.back } : undefined
}
