import { FIRST_PHOTOS, projectAssetsPath } from '../shared/api/assets'
import { requestEarly, requestKept } from '../shared/api/early'
import { libraryStartPath } from '../shared/api/hub'
import { similarPath } from '../shared/api/similar'
import { rememberedFilters, rememberedSource } from '../shared/sourceFilter'
import { storedPhotoOrder } from '../shared/photoOrder'

/** The code of each page, loaded when it is needed. */
export const pages = {
  projects: () => import('../pages/ProjectIndex'),
  workspace: () => import('../features/workspace'),
  library: () => import('../pages/Library'),
  share: () => import('../pages/Share'),
  trash: () => import('../pages/Trash'),
  similar: () => import('../pages/Similar'),
  sortOut: () => import('../pages/SortOut'),
  people: () => import('../pages/People'),
  person: () => import('../pages/Person'),
  whereElse: () => import('../pages/WhereElse'),
  map: () => import('../pages/PhotoMap'),
  switch: () => import('../pages/Switch'),
  thisPhone: () => import('../pages/ThisPhone'),
  devices: () => import('../pages/Devices'),
  galleries: () => import('../pages/Galleries'),
  gallery: () => import('../pages/GalleryPage'),
  creations: () => import('../pages/Creations'),
  colorProfiles: () => import('../pages/ColorProfiles'),
  filmProfile: () => import('../pages/FilmProfile'),
  creationEditor: () => import('../pages/CreationEditor'),
  notFound: () => import('../pages/NotFound'),
  sharedGallery: () => import('../pages/SharedGallery'),
}

/** The secret of the gallery whose link was opened, or null in the application itself. */
export const sharedToken = (pathname: string) => /^\/g\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null

/** Requests what the opened page needs at once, instead of one thing after the other. */
export function startPage(pathname: string) {
  if (sharedToken(pathname)) {
    pages.sharedGallery().catch(() => undefined)
    return
  }
  // Nobody can have logged in since, so "not logged in" shows the login at once.
  requestKept('/auth/me', ({ ok, status }) => ok || status === 401)
  const project = /^\/projects\/([^/]+)\/?$/.exec(pathname)?.[1]
  let code = pages.projects
  if (project) {
    code = pages.workspace
    requestEarly(`/v1/projects/${project}`)
    requestEarly(projectAssetsPath(project, storedPhotoOrder(), FIRST_PHOTOS))
  } else if (pathname === '/' || pathname === '/archive') {
    requestKept('/v1/projects')
  } else if (pathname === '/library' || pathname === '/hub') {
    requestKept(libraryStartPath(rememberedFilters()))
    code = pages.library
  } else if (pathname === '/share') {
    code = pages.share
  } else if (pathname === '/trash') {
    code = pages.trash
  } else if (pathname === '/similar') {
    requestEarly(similarPath(rememberedSource()))
    code = pages.similar
  } else if (pathname === '/sort-out') {
    code = pages.sortOut
  } else if (pathname === '/people') {
    requestEarly('/v1/subjects')
    code = pages.people
  } else if (pathname.startsWith('/people/')) {
    code = pages.person
  } else if (pathname.startsWith('/where-else/')) {
    code = pages.whereElse
  } else if (pathname === '/map') {
    requestEarly('/v1/image-hub/places')
    code = pages.map
  } else if (pathname === '/switch') {
    code = pages.switch
  } else if (pathname === '/this-phone') {
    code = pages.thisPhone
  } else if (pathname === '/devices') {
    code = pages.devices
  } else if (pathname === '/galleries') {
    requestEarly('/v1/galleries?fresh=true')
    code = pages.galleries
  } else if (pathname.startsWith('/galleries/')) {
    code = pages.gallery
  } else if (pathname === '/creations') {
    requestEarly('/v1/creations')
    code = pages.creations
  } else if (pathname === '/color-profiles') {
    requestEarly('/v1/color-profiles')
    requestEarly('/v1/lookup-tables')
    code = pages.colorProfiles
  } else if (pathname.startsWith('/color-profiles/')) {
    requestEarly('/v1/color-profiles')
    code = pages.filmProfile
  } else if (pathname.startsWith('/creations/')) {
    code = pages.creationEditor
  }
  // The router shows the error when it needs the page.
  code().catch(() => undefined)
}
