import { useEffect, useRef, useState } from 'react'
import { namesOf, t } from '../../shared/i18n'
import { topDialog } from '../../shared/openDialogs'

const CONTROLS =
  'button, a, summary, label, input, [role=tab], [role=menuitem], [role=menuitemcheckbox]'
const LOOK_EVERY = 200
/** Somebody who has not pressed it by then does something else. */
const LASTS = 60_000

const nameOf = (element: Element) =>
  (
    element.getAttribute('aria-label') ||
    (element as HTMLElement).innerText ||
    element.textContent ||
    element.getAttribute('placeholder') ||
    ''
  )
    .replace(/\s+/g, ' ')
    .trim()

/** "Share gallery of {n} photos…" for any number. */
const isNamed = (element: Element, name: string) => {
  const said = nameOf(element)
  const [before, after] = name.split('{n}')
  if (after === undefined) return said === name
  const number = said.slice(before.length, said.length - after.length)
  return said.startsWith(before) && said.endsWith(after) && /^\d[\d.,\s]*$/.test(number)
}

/**
 * The control with one of these names, as a whole or followed by a number and the like. The
 * server says them in English, and the page may be in another language.
 */
export function findControl(english: string[]): Element | undefined {
  const names = english.flatMap(namesOf)
  const dialog = topDialog()?.panel.current
  const seen = [...document.querySelectorAll(CONTROLS)].filter(
    (element) =>
      !element.closest('.agent-panel') &&
      element.getClientRects().length > 0 &&
      // What a dialog covers cannot be pressed. Its menus are beside it on the page.
      (!dialog || dialog.contains(element) || element.closest('[role="menu"]'))
  )
  return (
    // The first name is the best one, wherever it is on the page.
    names.map((name) => seen.find((element) => isNamed(element, name))).find(Boolean) ??
    seen.find((element) => names.some((name) => nameOf(element).startsWith(`${name} `)))
  )
}

/**
 * Highlights what to press, one control after the other. It is always the last one of the way
 * that can be seen, so it does not matter how the user gets there.
 */
export default function Pointer({ steps, onEnd }: { steps: string[][]; onEnd: () => void }) {
  const [box, setBox] = useState<{ rect: DOMRect; name: string } | null>(null)
  const end = useRef(onEnd)
  useEffect(() => {
    end.current = onEnd
  }, [onEnd])

  useEffect(() => {
    let shown: Element | undefined
    let last = false
    const look = () => {
      let step = steps.length - 1
      let found: Element | undefined
      for (; step >= 0 && !(found = findControl(steps[step])); step--);
      last = step === steps.length - 1
      if (found && found !== shown) found.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      shown = found
      setBox(found ? { rect: found.getBoundingClientRect(), name: nameOf(found) } : null)
    }
    const press = ({ target }: Event) => {
      if (last && shown?.contains(target as Node)) end.current()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') end.current()
    }
    const timer = window.setInterval(look, LOOK_EVERY)
    const enough = window.setTimeout(() => end.current(), LASTS)
    document.addEventListener('click', press, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('scroll', look, true)
    look()
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(enough)
      document.removeEventListener('click', press, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', look, true)
    }
  }, [steps])

  return (
    <>
      <p role="status" className="sr-only">
        {box ? t('Press {name}', { name: box.name }) : ''}
      </p>
      {box ? (
        <div
          aria-hidden="true"
          data-testid="pointer"
          className="agent-pointer"
          style={{
            left: box.rect.left - 5,
            top: box.rect.top - 5,
            width: box.rect.width + 10,
            height: box.rect.height + 10,
          }}
        />
      ) : null}
    </>
  )
}
