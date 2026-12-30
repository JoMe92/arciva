import { cleanup, fireEvent, screen } from '@testing-library/react'
import { beforeAll, expect, it, vi } from 'vitest'
import { pages } from '../pages'
import { idOf } from '../../shared/library/__tests__/fakePhone'
import {
  namedServer,
  nextPhone,
  open,
  outside,
  phone,
  PHOTO,
  refused,
  settled,
  WITH_SERVER,
} from './phoneWithoutServer'

/** Presses everything on a page. Each large page has a file, so that they run at the same time. */

// What a page loads when it is needed. Otherwise it appears only after the test has looked.
beforeAll(
  async () =>
    void (await Promise.all([
      import('../../components/modals/GeneralSettingsDialog'),
      import('../../features/hub/components/PlacePicker'),
      ...[pages.projects, pages.library, pages.thisPhone, pages.onlyWithServer].map((load) =>
        load()
      ),
    ])),
  240_000
)

/**
 * Everything that can be pressed or filled in now, by its name. The ones of a kind do the same, and
 * so do all fields for a number.
 */
function pressable() {
  const found = new Map<string, HTMLElement>()
  // Not `labels`, for which jsdom goes through the whole page for each element.
  const labels = new Map(
    [...document.querySelectorAll('label')].map((label) => [label.htmlFor, label.textContent])
  )
  const all = document.querySelectorAll<HTMLElement>(
    'button, summary, input:not([type=file], [type=range]), textarea, select, ' +
      '[role=menuitem], [role=tab], [role=switch], [role=option]'
  )
  for (const element of all) {
    if (element.matches(':disabled, [aria-disabled=true]')) continue
    const place = element.closest('[role=dialog], [role=menu], header, nav, aside, main')
    const label =
      element.closest('label')?.textContent ?? (element.id ? labels.get(element.id) : undefined)
    const name = element.getAttribute('aria-label') ?? label ?? element.textContent ?? ''
    if (name.endsWith('enter a number')) continue
    // A copy has its own menu with a new name. Duplicate once, and still try
    // the other actions on every layer, including the new copy.
    const menu = place?.getAttribute('aria-label') ?? place?.tagName ?? ''
    const key = name === 'Duplicate layer' ? 'Layer > Duplicate layer' : `${menu} > ${name.trim()}`
    if (!found.has(key)) found.set(key, element)
  }
  return found
}

/** Presses it, fills in a text and sends it, or chooses the next option. */
async function press(element: HTMLElement, pause = 20) {
  if (element instanceof HTMLSelectElement)
    fireEvent.change(element, { target: { value: element.options[1]?.value ?? '' } })
  else if (element.matches('textarea, input:not([type=checkbox], [type=radio], [type=color])')) {
    const type = element.getAttribute('type') ?? 'text'
    const value = { date: '2026-06-01', number: '1' }[type] ?? 'Some text'
    fireEvent.change(element, { target: { value } })
    fireEvent.keyDown(element, { key: 'Enter' })
  } else fireEvent.click(element)
  await settled(pause)
}

/** Whoever asks for a file gets one. */
function chooseFiles() {
  const click = HTMLElement.prototype.click
  vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
    if (!(this instanceof HTMLInputElement) || this.type !== 'file') return click.call(this)
    const [kind = '.jpg'] = this.accept.split(',').filter((one) => one.startsWith('.'))
    const file = new File(['LUT_3D_SIZE 2'], `file${kind}`, { type: 'image/jpeg' })
    fireEvent.change(this, { target: { files: [file] } })
  })
}

const isWithServer = (href: string) =>
  WITH_SERVER.some((page) => new URL(href).pathname.startsWith(page.replace(/^(\/[^/]+).*/, '$1')))

type Search = { ways?: string[][]; pressed: Set<string>; problems: Set<string> }

/** Continue where the last part stopped. The whole project page can exceed the time limit. */
async function pressEverything(path: string, first: string[], search: Search) {
  const { problems, pressed } = search
  const look = (after: string) => {
    for (const wish of [...outside.splice(0), ...refused.splice(0)])
      problems.add(`${after}: ${wish}`)
    for (const link of document.querySelectorAll('a'))
      if (isWithServer(link.href)) problems.add(`${after}: a link to ${link.pathname}`)
    if (screen.queryByText('This page needs a server')) problems.add(`${after}: the page`)
    const named = namedServer()
    if (named) problems.add(`${after}: ${named}`)
    // What is behind an error is not seen. A search by role would take as long as all the rest.
    const texts = [...document.querySelectorAll('button')].map((button) => button.textContent)
    if (texts.some((text) => text?.trim() === 'Reload')) problems.add(`${after}: an error`)
  }
  // Goes the same way again. Everything on it was looked at before, so it waits less.
  const start = async (way: string[], isNew = false) => {
    cleanup()
    localStorage.clear()
    nextPhone()
    phone.photo({ id: PHOTO })
    phone.photo({ id: idOf('2222'), state: 'removed' })
    await open(path, { pause: isNew ? undefined : 10 })
    look('at the start')
    for (const key of [...first, ...way]) {
      const step = pressable().get(key)
      if (step) await press(step, isNew ? undefined : 4)
    }
  }
  chooseFiles()
  if (!search.ways) {
    await start([], true)
    look(first.join(' → '))
    // The newest first: what a menu has just shown is still there.
    search.ways = [...pressable().keys()].map((key) => [key])
  }
  const { ways } = search
  const end = pressed.size + 100
  while (ways.length && pressed.size < end) {
    const way = ways.pop()!
    const last = way.at(-1)!
    if (pressed.has(last)) continue
    let before = pressable()
    if (window.location.pathname !== path || !before.has(last)) {
      await start(way.slice(0, -1))
      before = pressable()
    }
    pressed.add(last)
    const element = before.get(last)
    // It was only there for a moment, such as the button of a notice.
    if (!element) continue
    await press(element)
    look(way.join(' → '))
    // Another page has its own turn.
    if (window.location.pathname === path)
      for (const key of pressable().keys()) if (!before.has(key)) ways.push([...way, key])
  }
}

/** `among` is some of what has to be pressed, or it has not seen much and says nothing. */
export const pressesNothingForAServer = (path: string, among: string[], first: string[] = []) => {
  const search: Search = { pressed: new Set(), problems: new Set() }
  const parts = path.startsWith('/projects/') ? 10 : 2
  it.each(Array.from({ length: parts }, (_, index) => index + 1))(
    `has nothing on ${path} that asks a server when it is pressed, part %i of ${parts}`,
    async (part) => {
      if (part > 1) expect(search.ways).toBeDefined()
      await pressEverything(path, first, search)
      expect([...search.problems]).toEqual([])
    },
    900_000
  )

  it(`has pressed everything on ${path}`, () => {
    // If something is left, the page needs more parts.
    expect(search.ways).toEqual([])
    expect([...search.pressed]).toEqual(expect.arrayContaining(among))
  })
}
