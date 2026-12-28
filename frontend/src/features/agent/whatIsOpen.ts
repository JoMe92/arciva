import type { AgentContext } from '../../shared/api/agent'
import { openPart, topDialog } from '../../shared/openDialogs'

/** As much as the server takes. */
const MAX_TITLE = 200
const MAX_PART = 100
const MAX_FAILURE = 1000
const SECRET_FIELDS = 'input[type="password"], input[autocomplete*="password"]'
/** No word is that long. It is a key, a token, or the secret part of a link. */
const KEYS = /[\w+=~-]{32,}/g
/** Shorter ones are also parts of words. */
const SHORTEST_SECRET = 4

/** A message without anything that opens something. */
export function withoutSecrets(text: string): string {
  const typed = [...document.querySelectorAll<HTMLInputElement>(SECRET_FIELDS)]
    .map(({ value }) => value.trim())
    .filter((value) => value.length >= SHORTEST_SECRET)
  return typed.reduce((said, secret) => said.replaceAll(secret, '…'), text).replace(KEYS, '…')
}

const textOf = (element: Element) => {
  const { innerText } = element as HTMLElement
  // Without buttons such as "Try again", which are not part of the message.
  const buttons = [...element.querySelectorAll('button')].map((button) => button.textContent ?? '')
  return buttons
    .reduce((said, button) => said.replace(button, ' '), innerText || element.textContent || '')
    .replace(/\s+/g, ' ')
    .trim()
}

function failureIn(panel: HTMLElement): string {
  const { top, bottom } = panel.getBoundingClientRect()
  const alerts = [...panel.querySelectorAll('[role="alert"]')].filter(textOf)
  const inSight = alerts.filter((alert) => {
    const box = alert.getBoundingClientRect()
    return box.bottom > top && box.top < bottom
  })
  return (inSight.length ? inSight : alerts).map(textOf).join(' ')
}

/**
 * The dialog the user sees, for the assistant: its title, its part and the failure it shows.
 * Never what is in its fields, which can be passwords and tokens.
 */
export function whatIsOpen(): Pick<AgentContext, 'dialog' | 'part' | 'failure'> {
  const dialog = topDialog()
  if (!dialog) return {}
  const panel = dialog.panel.current
  const failure = panel ? withoutSecrets(failureIn(panel)) : ''
  return {
    dialog: withoutSecrets(dialog.title).slice(0, MAX_TITLE),
    part: openPart()?.slice(0, MAX_PART),
    failure: failure.slice(0, MAX_FAILURE) || undefined,
  }
}
