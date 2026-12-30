import { t } from './i18n'
export type ShortcutSection = { title: string; keys: Array<[keys: string, effect: string]> }

/** Decrease and increase, in the same order on the sliders and in the shortcut list. */
export const BRUSH_KEYS = {
  size: ['[', ']'],
  softness: [',', '.'],
} as const

/** The same keys as in docs/user-guide/shortcuts.md. Change both. */
const EVERYWHERE: ShortcutSection = {
  title: t('Everywhere'),
  keys: [
    ['?', t('Show the shortcuts of this page')],
    [t('Shift + P'), t('Go to the projects')],
    [t('Shift + L'), t('Go to the library')],
    [t('Shift + A'), t('Go to the archive')],
    [t('Shift + F10'), t('Open the menu of what has the focus')],
    [t('Menu key'), t('Open the menu of what has the focus')],
  ],
}

const ASSISTANT: ShortcutSection = {
  title: t('Assistant'),
  keys: [['A', t('Open or close the assistant')]],
}

const ASSISTANT_DIVIDER: ShortcutSection = {
  title: t('Assistant divider'),
  keys: [
    [t('Left / Right arrows'), t('Resize assistant')],
    [t('Home / End'), t('Set the smallest or largest width')],
  ],
}

const PROJECTS: ShortcutSection = {
  title: t('Projects'),
  keys: [
    ['N', t('New project')],
    ['/', t('Search the projects')],
  ],
}

const ARCHIVE: ShortcutSection = {
  title: t('Archive'),
  keys: [['/', t('Search the projects')]],
}

const LIBRARY: ShortcutSection = {
  title: t('Library'),
  keys: [
    ['/', t('Search the photos')],
    [t('Enter in the search'), t('Search by meaning, if it is ready')],
    [t('Arrow keys'), t('Move between photos')],
    [t('Home / End'), t('First and last photo')],
    [t('Enter', undefined, 'key'), t('Open the photo in the grid')],
    [t('Shift + arrow keys'), t('Select more photos in the grid')],
    [t('Shift + Home / End'), t('Select to the first or last photo')],
    [t('Shift + click'), t('Select a range of photos')],
    [t('Space'), t('Select the photo with the frame')],
    [t('Ctrl + A'), t('Select all photos')],
    ['L', t('Add the selected photos to a project')],
    ['E', t('Export the selected photos')],
    [t('R / Shift + R'), t('Turn the selected photos right or left')],
    [t('Delete', undefined, 'key'), t('Move the selected photos to the trash')],
    [t('Esc'), t('End the selection')],
  ],
}

const OPEN_PHOTO: ShortcutSection = {
  title: t('Open photo in the library'),
  keys: [
    [t('Left / Right arrows'), t('Move between photos')],
    ['+ / - / 0', t('Zoom in, zoom out, fit')],
    ['F', t('Show only the photo')],
    ['I', t('Info')],
    ['L', t('Add to a project')],
    ['E', t('Export')],
    [t('R / Shift + R'), t('Turn right or left')],
    [t('Delete', undefined, 'key'), t('Move to the trash')],
    [t('Esc'), t('Close')],
  ],
}

const TRASH: ShortcutSection = {
  title: t('Trash'),
  keys: [
    [t('Arrow keys'), t('Move between photos')],
    [t('Home / End'), t('First and last photo')],
    [t('Shift + arrow keys'), t('Select more photos in the grid')],
    [t('Shift + Home / End'), t('Select to the first or last photo')],
    [t('Shift + click'), t('Select a range of photos')],
    [t('Enter', undefined, 'key'), t('Open the photo in the grid')],
    [t('Space'), t('Select the photo with the frame')],
    [t('Ctrl + A'), t('Select all photos')],
    [t('Delete', undefined, 'key'), t('Delete the selected photos for good, after a question')],
    [t('Esc'), t('End the selection')],
  ],
}

const OPEN_PHOTO_IN_TRASH: ShortcutSection = {
  title: t('Open photo in the trash'),
  keys: [
    [t('Left / Right arrows'), t('Move between photos')],
    ['+ / - / 0', t('Zoom in, zoom out, fit')],
    ['F', t('Show only the photo')],
    [t('Delete', undefined, 'key'), t('Delete the photo for good, after a question')],
    [t('Esc'), t('Close')],
  ],
}

const SIMILAR: ShortcutSection = {
  title: t('Open photo in the similar photos'),
  keys: [
    [t('Left / Right arrows'), t('Move between photos')],
    [t('X / Delete'), t('Mark for the trash, or remove the mark')],
    ['+ / - / 0', t('Zoom in, zoom out, fit')],
    [t('Esc'), t('Back to the groups')],
  ],
}

const ONE_BY_ONE: ShortcutSection = {
  title: t('Sort out one by one'),
  keys: [
    [t('Up arrow'), t('Keep the photo')],
    [t('Down arrow'), t('Move to the trash')],
    [t('Delete', undefined, 'key'), t('Move to the trash')],
    [t('Left / Right arrows'), t('Move between photos')],
    [t('Ctrl + Z'), t('Take back the last decision')],
    ['+ / - / 0', t('Zoom in, zoom out, fit')],
    [t('Esc'), t('Back to the groups')],
  ],
}

const PROJECT: ShortcutSection[] = [
  {
    title: t('Look and move'),
    keys: [
      ['/', t('Search the photos')],
      [t('Enter in the search'), t('Search by meaning, if it is ready')],
      ['G', t('Switch to the grid view')],
      ['D', t('Open detail view')],
      [t('Left / Right arrows'), t('Move between photos')],
      [t('Up / Down arrows'), t('Move between rows in the grid')],
      [t('Home / End'), t('First and last photo')],
      [t('Shift + arrow keys'), t('Select more photos in the grid')],
      [t('Shift + Home / End'), t('Select to the first or last photo')],
      [t('Shift + click'), t('Select a range of photos')],
      [t('Enter', undefined, 'key'), t('Open the photo in the grid')],
      ['F', t('Show only the photo')],
      ['Z', t('Show every pixel, and back to the whole photo')],
      ['+ / -', t('Zoom in, zoom out')],
      ['I', t('Show the info of the photo')],
      [t('Hold B'), t('With Photo selected, show the photo without edits')],
      ['H', t('Show the histogram')],
      ['J', t('Mark lost highlights and shadows (with the histogram)')],
      ['S', t('Slideshow')],
      [t('Esc'), t('Close, or show the controls again')],
    ],
  },
  {
    title: t('Choose and rate'),
    keys: [
      ['1-5', t('Stars. With Shift, the next photo follows')],
      ['0', t('Remove the stars')],
      ['P / X', t('Pick / reject')],
      ['U', t('Remove pick and reject')],
      ['6 / 7 / 8 / 9', t('Red, yellow, green, blue label')],
      [t('Ctrl + A'), t('Select all photos in the grid')],
      [t('Esc'), t('Return to one selected photo in the grid')],
      [t('Shift + C'), t('Compare two to four selected photos')],
      [t('Ctrl + G'), t('Stack the selected photos, with Shift dissolve the stack')],
      [t('Shift + S'), t('Open or close the stack')],
    ],
  },
  {
    title: t('Edit'),
    keys: [
      ['Q', t('Edit the photo')],
      [t('Shift + Q'), t('Correct all photos automatically (grid)')],
      ['C / V', t('Copy edits and paste them to the selection')],
      [t('Shift + V'), t('Choose which edits to paste')],
      [
        t('R / Shift + R'),
        t('Turn right or left. In Edit, “Edit all” sets which photos turn.'),
      ],
      [t('Ctrl + Z'), t('Undo edits, marks and stacks, with Shift redo')],
      [t('Ctrl + S'), t('Save the edits now')],
      ['E', t('Export with no layer selected')],
      [t('Delete', undefined, 'key'), t('Remove the selection from the project')],
    ],
  },
  {
    title: t('With a layer chosen'),
    keys: [
      ['B', t('Brush for the mask')],
      ['E', t('Take away from the mask with the brush')],
      [t('Hold Alt'), t('While brushing, switch between adding and removing')],
      ['M', t('Show or hide the mask')],
      ['O', t('Dodge & Burn: change between lightening and darkening')],
      [t('Up / Down arrows'), t('Move the layer by its handle')],
    ],
  },
  {
    title: t('Mask and repair tools'),
    keys: [
      [BRUSH_KEYS.size.join(' / '), t('Smaller or larger brush, also for repairs')],
      [BRUSH_KEYS.softness.join(' / '), t('Harder or softer edge of the mask brush')],
      [t('Esc'), t('Put the tool away')],
    ],
  },
  {
    title: t('Mask and repair handles'),
    keys: [
      [t('Enter / Space'), t('Place a new gradient or ellipse')],
      ['Tab', t('Go to the next handle')],
      [t('Arrow keys'), t('Move the gradient, ellipse or repair source by its handle')],
      [t('Shift + arrow keys'), t('Move five times as far')],
      [t('Esc'), t('Return to the tool')],
    ],
  },
  {
    title: t('Choosing a point on the photo'),
    keys: [
      [t('Arrow keys'), t('Move the cross to an object or color')],
      [t('Shift + arrow keys'), t('Move five times as far')],
      [t('Enter / Space'), t('Choose the point under the cross')],
      [t('Esc'), t('Return to the tool')],
    ],
  },
  {
    title: t('Lines in Geometry'),
    keys: [
      ['Tab', t('Go to the next end of a line')],
      [t('Arrow keys'), t('Move the focused end')],
      [t('Shift + arrow keys'), t('Move five times as far')],
      [t('Delete', undefined, 'key'), t('Remove the line with the focused end')],
      [t('Esc'), t('Finish changing lines')],
    ],
  },
  {
    title: t('Before and after'),
    keys: [
      ['Y', t('Show before and after side by side')],
      [t('Left / Right arrows'), t('Move the focused line between before and after')],
    ],
  },
  {
    title: t('Sliders and curves'),
    keys: [
      [t('Arrow keys'), t('Move the slider, or the chosen point of a curve')],
      [t('Shift + arrow keys'), t('Move it ten times as far')],
      [t('Alt + arrow keys'), t('Move the slider by a tenth of a step')],
      [t('Delete', undefined, 'key'), t('Remove an inner point of the curve')],
    ],
  },
  {
    title: t('Color wheels'),
    keys: [
      [t('Arrow keys'), t('On a color wheel: change the hue (← →) or the saturation (↑ ↓)')],
      [t('Shift + arrow keys'), t('Move it ten times as far')],
    ],
  },
  {
    title: t('While cropping'),
    keys: [
      [t('Arrow keys'), t('Move the focused frame')],
      [t('Shift + arrow keys'), t('Change the size of the frame')],
      [t('Enter', undefined, 'key'), t('Crop the photo')],
      [t('Esc'), t('Cancel')],
    ],
  },
  {
    title: t('Comparing photos'),
    keys: [
      ['+ / - / 0', t('Zoom in, zoom out, fit')],
      [t('Esc'), t('Close')],
    ],
  },
  {
    title: t('Slideshow'),
    keys: [
      ['Tab / Shift+Tab', t('Show the controls and move through them forwards or backwards')],
      [t('Space'), t('Pause or play')],
      [t('Left / Right arrows'), t('Move between photos')],
      [t('Esc'), t('Close')],
    ],
  },
]

const PANELS: ShortcutSection = {
  title: t('Side panels'),
  keys: [
    ['Alt + [ / ]', t('Hide or show the left panel')],
    [t('Left / Right arrows'), t('Resize the panel at the focused divider')],
    [t('Enter / Space'), t('Hide or show the panel at the divider')],
  ],
}

const CREATION: ShortcutSection = {
  title: t('Collages, books and films'),
  keys: [
    ['Tab', t('Go to the next photo or text')],
    [t('Arrows'), t('Move what is chosen, with Shift ten times as far')],
    [t('Delete', undefined, 'key'), t('Remove it from the page')],
    [t('Esc'), t('Choose nothing')],
    [t('Alt + drag'), t('Move without snapping to lines')],
    [t('Shift + drag a corner'), t('Keep the proportions')],
    [t('Ctrl + Z'), t('Undo, with Shift redo')],
  ],
}

const FILM: ShortcutSection = {
  title: t('Film development'),
  keys: [['N', t('Open the development of film')]],
}

export type ShortcutOptions = {
  filmOffered?: boolean
  assistant?: boolean
  compact?: boolean
}

function pageKeys(pathname: string, { filmOffered, compact }: ShortcutOptions): ShortcutSection[] {
  if (pathname.startsWith('/projects/'))
    return [...PROJECT, ...(compact ? [] : [PANELS]), ...(filmOffered ? [FILM] : [])]
  if (pathname.startsWith('/creations/')) return [CREATION]
  if (pathname === '/library') return [LIBRARY, OPEN_PHOTO]
  if (pathname === '/trash') return [TRASH, OPEN_PHOTO_IN_TRASH]
  if (pathname === '/similar') return [SIMILAR]
  if (pathname === '/sort-out') return [ONE_BY_ONE]
  if (pathname === '/') return [PROJECTS]
  if (pathname === '/archive') return [ARCHIVE]
  return []
}

/** What helps on a page comes first. */
export function shortcutsOf(pathname: string, options: ShortcutOptions = {}): ShortcutSection[] {
  const sections = pageKeys(pathname, options)
  sections.push(EVERYWHERE)
  if (options.assistant) {
    sections.push(ASSISTANT)
    if (!options.compact) sections.push(ASSISTANT_DIVIDER)
  }
  return sections
}
