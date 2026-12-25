import CollageIcon from '../shared/icons/CollageIcon'
import LibraryIcon from '../shared/icons/LibraryIcon'
import LinkIcon from '../shared/icons/LinkIcon'
import MapIcon from '../shared/icons/MapIcon'
import PaletteIcon from '../shared/icons/PaletteIcon'
import PeopleIcon from '../shared/icons/PeopleIcon'
import SimilarIcon from '../shared/icons/SimilarIcon'
import TrashIcon from '../shared/icons/TrashIcon'

/** Everything that belongs to the library. The title of each page is its name here. */
export const LIBRARY_PAGES = [
  { to: '/library', label: 'All photos', Icon: LibraryIcon },
  { to: '/map', label: 'Map', Icon: MapIcon },
  { to: '/people', label: 'People and things', Icon: PeopleIcon, also: '/where-else' },
  { to: '/similar', label: 'Similar photos', Icon: SimilarIcon },
  { to: '/creations', label: 'Collages', Icon: CollageIcon },
  { to: '/galleries', label: 'Shared galleries', Icon: LinkIcon },
  { to: '/color-profiles', label: 'Color profiles', Icon: PaletteIcon },
  { to: '/trash', label: 'Trash', Icon: TrashIcon },
]

/** The page of the library that an address belongs to. */
export const libraryPageOf = (pathname: string) => {
  const first = pathname.replace(/^(\/[^/]+)\/.*/, '$1')
  return LIBRARY_PAGES.find(({ to, also }) => to === first || also === first)
}
