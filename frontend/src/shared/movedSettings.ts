/**
 * In the app for phones, the interface has the address of the server, and a browser keeps its
 * storage by address. So a change of the server begins with an empty one. The settings of the
 * interface move along. Every key of the storage is in one of these two lists, or a test fails.
 */

/** How this person likes the interface. Nothing here names a project, a photo or an account. */
export const MOVES: readonly string[] = [
  'arciva-install-hint-dismissed',
  'arciva-ios-hint-dismissed',
  'arciva-language',
  'arciva-photo-ground',
  'arciva-photo-order',
  'arciva-theme-mode',
  'arciva-thumb-size',
  'arciva.creation-format',
  'arciva:photo-source',
  'assistant:split',
  'assistant:width',
  'slideshow-seconds',
  'workspace-brushes',
  'workspace-curve-channel',
  'workspace-edit-groups',
  'workspace-edit-tab',
  'workspace-export-last',
  'workspace-export-last-device',
  'workspace-export-presets',
  'workspace-hidden-effects',
  'workspace-hsl-color',
  'workspace-layer-effects',
  'workspace-levels-channel',
  'workspace-mask-display',
  'workspace-new-layer',
  'workspace-next-after-rating',
  'workspace-panel-tab',
  'workspace-photo-aids',
  'workspace-print-layout',
  'workspace:left-panel-collapsed',
  'workspace:left-width',
  'workspace:right-panel-collapsed',
  'workspace:right-width',
]

/** What belongs to an account or its photos. Some of them end with an ID, so this is the beginning. */
export const STAYS: readonly string[] = [
  // Changes that were not sent. The library of the phone has those that nobody may lose.
  'arciva:unsaved:',
  // The next server may be a newer one.
  'arciva:server-is-old',
  // Update reminders can name the owner and the release offered by this server.
  'arciva:update:',
  'arciva-welcomed-',
  'arciva-phone-ai-asked-',
  'arciva-phone-ai-no-',
  'arciva:open-folders-seen',
  'arciva:seen-broken-photos',
  'assistant:chat',
  'stoneTrail:archive',
  'stoneTrail:lastOpened',
  'stoneTrail:lastOpenedAt',
  'workspace-last-visits',
  // Only on the page for visitors, which is not part of the app.
  'arciva-visitor-knows-',
]

/** For the page at the next address. Null says that it has to forget its older one. */
export const settingsToMove = (): Record<string, string | null> => {
  try {
    return Object.fromEntries(MOVES.map((key) => [key, window.localStorage.getItem(key)]))
  } catch {
    // Without a storage, there are no settings.
    return {}
  }
}
