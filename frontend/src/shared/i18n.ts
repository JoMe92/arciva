import { cloneElement, type ReactElement, type ReactNode } from 'react'
import { LANGUAGE, LOCALE, type Language } from './language'

export type Texts = Readonly<Record<string, string>>
/** What the interface says itself, and what the server says. */
type Translation = { texts: Texts; fromServer: Texts }
type Values = Record<string, string | number | null | undefined>

/** Each language is a file of its own, and the page only waits for the chosen one. */
const FILES: Partial<Record<Language, () => Promise<{ default: Translation }>>> = {
  de: () => import('../locales/de'),
}

let texts: Texts = {}
let sentences: { pattern: RegExp; text: string }[] = []

export function setTexts(next: Texts, server: Texts = {}) {
  texts = { ...server, ...next }
  sentences = Object.entries(server)
    .filter(([sentence]) => sentence.includes('{'))
    .map(([sentence, text]) => ({ pattern: patternOf(sentence), text }))
}

/** `Page {number} is empty.` finds this sentence with any number in it. */
const patternOf = (sentence: string) =>
  new RegExp(
    `^${sentence.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, '(?<$1>.+?)')}$`,
    's'
  )

/** Has to end before the first component is loaded. Without the file, all is in English. */
export async function loadTexts(): Promise<void> {
  document.documentElement.lang = LANGUAGE
  const file = FILES[LANGUAGE]
  if (file)
    await file().then(({ default: next }) => setTexts(next.texts, next.fromServer), console.error)
}

const put = (text: string, values?: Values) =>
  values
    ? text.replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name] ?? '') : all))
    : text

/** Separates the English text from what tells it apart from the same text elsewhere. */
export const CONTEXT = ' ¦ '

/**
 * A text in the language of the user. The English one is the key, so it stays readable here.
 * `values` replace names in braces. `context` tells apart what is one word in English only.
 */
export function t(text: string, values?: Values, context?: string): string {
  const known = context ? texts[text + CONTEXT + context] : undefined
  return put(known ?? texts[text] ?? text, values)
}

/** The server writes 6,128, which is another number in German. */
const inOwnDigits = (values: Values = {}): Values =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      /^\d{1,3}(,\d{3})+$/.test(String(value))
        ? Number(String(value).replaceAll(',', '')).toLocaleString(LOCALE)
        : value,
    ])
  )

/**
 * A sentence of the server, which only knows English. If it is not known here, for example
 * because the server is newer than this page, it stays as it is.
 */
export function fromServer(sentence: string): string {
  if (texts[sentence]) return texts[sentence]
  for (const { pattern, text } of sentences) {
    const found = pattern.exec(sentence)
    if (found) return put(text, inOwnDigits(found.groups))
  }
  return sentence
}

/**
 * A label in the middle of a sentence. English writes it in lower case there, but not every
 * language does.
 */
export const inSentence = (label: string) => (LANGUAGE === 'en' ? label.toLowerCase() : label)

const rules = new Intl.PluralRules(LANGUAGE)
const FORMS: Partial<Record<Intl.LDMLPluralRule, number>> = { one: 0 }

/** `count(3, '{n} photo', '{n} photos')`: the right one of the two, with the number. */
export function count(n: number, one: string, many: string, values?: Values): string {
  const form = FORMS[rules.select(n)] === 0 ? one : many
  return t(form, { ...values, n: n.toLocaleString(LOCALE) })
}

/**
 * A sentence with elements in it, which a translation can put in another order:
 * `rich('Look under <0>Settings</0>.', [<strong />])`. Everything between is in the element.
 */
export function rich(text: string, elements: ReactElement[], values?: Values): ReactNode[] {
  const parts = t(text, undefined).split(/<(\d+)(?:\/>|>(.*?)<\/\1>)/s)
  const found: ReactNode[] = []
  // Text, number of the element, and what is in it, again and again.
  for (let at = 0; at < parts.length; at += 3) {
    if (parts[at]) found.push(put(parts[at], values))
    const element = elements[Number(parts[at + 1])]
    if (!element) continue
    const inside = parts[at + 2]
    found.push(
      inside === undefined
        ? cloneElement(element, { key: at })
        : cloneElement(element, { key: at }, put(inside, values))
    )
  }
  return found
}
