import type { ComponentProps } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuickFixPanel } from '../components/QuickFixPanel'

/** Somebody who controls the page by voice says what is written on a button. */
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

function visibleText(element: Element): string {
  const copy = element.cloneNode(true) as Element
  copy.querySelectorAll('[aria-hidden="true"], .sr-only, svg').forEach((part) => part.remove())
  return copy.textContent ?? ''
}

/** Buttons whose name does not have the words on them, one after the other. */
function otherNames(): string[] {
  return [...document.querySelectorAll('button[aria-label], a[aria-label]')]
    .map((button) => [visibleText(button).trim(), button.getAttribute('aria-label') ?? ''])
    .filter(([text, name]) => !` ${words(name).join(' ')} `.includes(` ${words(text).join(' ')} `))
    .filter(([text]) => words(text).length)
    .map(([text, name]) => `"${text}" is called "${name}"`)
}

/** Headings that are more than one level below the one before them. */
function skippedLevels(): string[] {
  // The panel is below the name of the page and that of the panel.
  let before = 2
  return [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].flatMap((heading) => {
    const level = Number(heading.tagName[1])
    const skipped = level > before + 1
    before = level
    return skipped ? [`h${level} ${heading.textContent}`] : []
  })
}

describe.each(['en', 'de'])('names and headings (%s)', (language) => {
  beforeEach(async () => {
    window.localStorage.clear()
    vi.resetModules()
    if (language === 'de') {
      const { setTexts } = await import('../../../shared/i18n')
      const { default: de } = await import('../../../locales/de')
      setTexts(de.texts, de.fromServer)
    }
  })

  it.each([true, false])('in all parts of the panel (compact: %s)', async (compact) => {
    const { QuickFixPanel: Panel } = await import('../components/QuickFixPanel')
    const { createDefaultQuickFixState } = await import('../quickFixState')
    const state = createDefaultQuickFixState()
    state.vignette.amount = -0.4
    const props: ComponentProps<typeof QuickFixPanel> = {
      compact,
      hasSelection: true,
      selectionCount: 1,
      onStartCrop: vi.fn(),
      cropping: false,
      onAuto: vi.fn(),
      onApplyLook: vi.fn(),
      film: true,
      quickFixState: state,
      onQuickFixChange: vi.fn(),
      onQuickFixGroupReset: vi.fn(),
      onQuickFixGlobalReset: vi.fn(),
      previewBusy: false,
      onUndo: vi.fn(),
      onRedo: vi.fn(),
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Panel {...props} />
        </MemoryRouter>
      </QueryClientProvider>
    )
    const found = new Set<string>()
    const look = () =>
      [...otherNames(), ...skippedLevels()].forEach((problem) => found.add(problem))
    for (const tab of screen.getAllByRole('tab')) {
      fireEvent.click(tab)
      look()
      const switches = document.querySelectorAll(
        compact ? '[role="group"] > button[aria-pressed]' : 'section button[aria-expanded="false"]'
      )
      for (const button of switches) {
        fireEvent.click(button)
        look()
      }
    }
    expect([...found]).toEqual([])
  })
})
