/** On a Mac, Cmd takes the place of Ctrl, and the key above Enter deletes. */
export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform)

/** Letters belong to a field while the user writes in it. */
export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches('textarea, select, input:not([type="range"], [type="checkbox"])'))

/** Whether the key changes the slider that has the focus. */
export const movesSlider = ({ key, target }: KeyboardEvent) =>
  /^(Arrow|Page|Home$|End$)/.test(key) &&
  target instanceof HTMLElement &&
  target.matches('input[type="range"]')

/** Whether a dialog or a menu lies on the page, so that keys must not change what is below. */
export const coversPhotos = () => Boolean(document.querySelector('[role="dialog"], [role="menu"]'))

export const isDeleteKey = (key: string) => key === 'Delete' || (key === 'Backspace' && isMac())

/** How a shortcut is written for this computer. */
export const keyLabel = (keys: string) => (isMac() ? keys.replace(/\b(Ctrl|Strg)\b/g, 'Cmd') : keys)

/** The same shortcut for `aria-keyshortcuts`, which has names of its own in every language. */
export const ariaKeys = (keys: string) =>
  keys
    .replace(/ /g, '')
    .replace(/\b(Ctrl|Strg)\b/g, isMac() ? 'Meta' : 'Control')
    .replace(/\bUmschalt\b/g, 'Shift')
