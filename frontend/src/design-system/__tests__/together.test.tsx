import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import components from '../components.css?raw'
import ModalShell from '../../components/modals/ModalShell'
import { OverlayDialog } from '../../features/workspace/components/Common'

/* Keeps D128 to D131 of docs/design-system/findings.md from coming back. */

const SOURCES = import.meta.glob<string>(['/src/**/*.tsx', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
const source = (path: string) => {
  const text = SOURCES[`/src/${path}`]
  if (text === undefined) throw new Error(`${path} is gone: take it out of this test`)
  return text
}

describe('switching a view (FORM-6)', () => {
  it('is ViewSegments in the library and in a project', () => {
    for (const path of [
      'features/hub/ImageHubBrowser.tsx',
      'features/workspace/components/TopBar.tsx',
    ])
      expect(source(path), path).toContain('<ViewSegments')
  })

  it('and a switch in a menu has the look of every switch', () => {
    expect(source('components/MenuEntries.tsx')).toContain('`switch ${')
  })
})

describe('"Try again" (BTN-2, FB-7)', () => {
  it('is outlined on every page', () => {
    const wrong = Object.entries(SOURCES).flatMap(([path, text]) =>
      (text.match(/<button\b(?:(?!<\/button>)[\s\S])*?(?:t|say)\('Try again'\)/g) ?? [])
        // Only the last button before the words.
        .map((found) => found.slice(found.lastIndexOf('<button')))
        .filter((button) => !/btn--secondary|btn--photo border-|\{otherButton/.test(button))
        .map(() => path.replace('/src/', ''))
    )
    expect(wrong).toEqual([
      // A sign in the header that is a button as a whole.
      'components/SaveStatus.tsx',
    ])
  })
})

it('marks a pressed button without moving its label or using the focus ring (BTN-9)', () => {
  // jsdom reads the rules, but skips them inside a cascade layer.
  const style = document.createElement('style')
  const [, layer] = components.split('@layer components {')
  style.textContent = layer.slice(0, layer.search(/^}/m))
  const button = document.createElement('button')
  document.head.append(style)
  document.body.append(button)
  try {
    button.focus()
    for (const name of [
      'btn btn--secondary',
      'btn btn--plain',
      'icon-button',
      'icon-button icon-button--plain',
    ]) {
      button.className = name
      button.setAttribute('aria-pressed', 'false')
      const idle = getComputedStyle(button)
      button.setAttribute('aria-pressed', 'true')
      const chosen = getComputedStyle(button)
      expect(chosen.boxShadow, name).toContain('inset')
      expect(chosen.boxShadow, name).not.toBe(idle.boxShadow)
      expect(chosen.borderWidth, name).toBe(idle.borderWidth)
      expect(chosen.outline, name).toContain('var(--focus)')
      expect(chosen.outline, name).toBe(idle.outline)
    }
  } finally {
    button.remove()
    style.remove()
  }
})

describe('the focus of a dialog (DLG-7)', () => {
  function Page({ overlay }: { overlay: boolean }) {
    const [open, setOpen] = useState(false)
    const close = () => setOpen(false)
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open it
        </button>
        {!open ? null : overlay ? (
          <OverlayDialog title="Filters" onClose={close}>
            Text
          </OverlayDialog>
        ) : (
          <ModalShell title="Filters" onClose={close}>
            Text
          </ModalShell>
        )}
      </>
    )
  }

  it.each([true, false])('goes in and comes back (as an overlay: %s)', (overlay) => {
    render(<Page overlay={overlay} />)
    const opener = screen.getByRole('button', { name: 'Open it' })
    opener.focus()
    fireEvent.click(opener)
    const dialog = screen.getByRole('dialog', { name: 'Filters' })
    expect(dialog).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opener).toHaveFocus()
  })
})

describe('the export', () => {
  it('is built from the shared elements', () => {
    const dialog = source('features/workspace/ExportDialog.tsx')
    for (const part of ['<OptionCards', '<Disclosure', '<DeleteQuestion', '<progress'])
      expect(dialog).toContain(part)
    const form = source('features/workspace/ExportSettingsForm.tsx')
    for (const part of ['<Field', '<SegmentedChoice', '<SliderControl'])
      expect(form).toContain(part)
    expect(dialog + form).not.toMatch(/type="(range|radio)"|rounded-2xl|role="progressbar"/)
  })
})
