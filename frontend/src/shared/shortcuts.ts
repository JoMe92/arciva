export type ShortcutSection = { title: string; keys: Array<[keys: string, effect: string]> }

/** The same keys as in docs/user-guide/shortcuts.md, which has the rare ones as well. */
const EVERYWHERE: ShortcutSection = {
  title: 'Everywhere',
  keys: [
    ['?', 'Show the shortcuts of this page'],
    ['A', 'Open or close the assistant, once it is switched on'],
    ['Shift + P', 'Go to the projects'],
    ['Shift + L', 'Go to the library'],
    ['Shift + A', 'Go to the archive'],
    ['Shift + F10', 'Open the menu of what has the focus'],
  ],
}

const PROJECTS: ShortcutSection = {
  title: 'Projects',
  keys: [
    ['N', 'New project'],
    ['/', 'Search the projects'],
  ],
}

const LIBRARY: ShortcutSection = {
  title: 'Library',
  keys: [
    ['/', 'Search the photos'],
    ['Ctrl + A', 'Select all photos'],
    ['L', 'Add the selected photos to a project'],
    ['E', 'Export the selected photos'],
    ['R / Shift + R', 'Turn the selected photos right or left'],
    ['Delete', 'Move the selected photos to the trash'],
    ['Esc', 'End the selection'],
  ],
}

const OPEN_PHOTO: ShortcutSection = {
  title: 'Open photo in the library',
  keys: [
    ['Left / Right arrows', 'Move between photos'],
    ['+ / - / 0', 'Zoom in, zoom out, fit'],
    ['F', 'Show only the photo'],
    ['I', 'Info'],
    ['L', 'Add to a project'],
    ['E', 'Export'],
    ['R / Shift + R', 'Turn right or left'],
    ['Delete', 'Move to the trash'],
  ],
}

const PROJECT: ShortcutSection[] = [
  {
    title: 'Look and move',
    keys: [
      ['G', 'Switch to the grid view'],
      ['D', 'Open detail view'],
      ['Arrow keys', 'Move between photos'],
      ['Home / End', 'First and last photo'],
      ['Shift + arrow keys', 'Select more photos in the grid'],
      ['Enter', 'Open the photo in the grid'],
      ['F', 'Show only the photo'],
      ['I', 'Show the info of the photo'],
      ['Hold B', 'Show the photo without edits'],
      ['Y', 'Show before and after side by side'],
      ['H', 'Show the histogram'],
      ['J', 'Mark lost highlights and shadows (with the histogram)'],
      ['S', 'Slideshow'],
      ['Alt + [ / ]', 'Hide or show the left panel'],
    ],
  },
  {
    title: 'Choose and rate',
    keys: [
      ['1-5', 'Stars. With Shift, the next photo follows'],
      ['0', 'Remove the stars'],
      ['P / X', 'Pick / reject'],
      ['U', 'Remove pick and reject'],
      ['6 / 7 / 8 / 9', 'Red, yellow, green, blue label'],
      ['Ctrl + A', 'Select all photos in the grid'],
      ['Shift + C', 'Compare two to four selected photos'],
      ['Ctrl + G', 'Stack the selected photos, with Shift dissolve the stack'],
      ['Shift + S', 'Open or close the stack'],
    ],
  },
  {
    title: 'Edit',
    keys: [
      ['Q', 'Edit the photo'],
      ['N', 'Open or leave the film studio'],
      ['C / V', 'Copy edits and paste them to the selection'],
      ['Shift + V', 'Choose which edits to paste'],
      ['R / Shift + R', 'Turn the selection to the right or left'],
      ['Ctrl + Z', 'Undo edits, marks and stacks, with Shift redo'],
      ['E', 'Export'],
      ['Delete', 'Remove the selection from the project'],
    ],
  },
]

const CREATION: ShortcutSection = {
  title: 'Collages, books and films',
  keys: [
    ['Tab', 'Go to the next photo or text'],
    ['Arrows', 'Move what is chosen, with Shift ten times as far'],
    ['Delete', 'Remove it from the page'],
    ['Esc', 'Choose nothing'],
    ['Alt + drag', 'Move without snapping to lines'],
    ['Shift + drag a corner', 'Keep the proportions'],
    ['Ctrl + Z', 'Undo, with Shift redo'],
  ],
}

/** What helps on a page comes first. */
export function shortcutsOf(pathname: string): ShortcutSection[] {
  if (pathname.startsWith('/projects/')) return [...PROJECT, EVERYWHERE]
  if (pathname.startsWith('/creations/')) return [CREATION, EVERYWHERE]
  if (pathname === '/library') return [LIBRARY, OPEN_PHOTO, EVERYWHERE]
  if (pathname === '/' || pathname === '/archive') return [PROJECTS, EVERYWHERE]
  return [EVERYWHERE]
}
