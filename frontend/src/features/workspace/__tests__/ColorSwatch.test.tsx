import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import german from '../../../locales/de'

it('closes with Escape, which then does nothing else, and with a click beside it', async () => {
  const { ColorSwatch } = await import('../components/Common')
  const onKeyDown = vi.fn()
  window.addEventListener('keydown', onKeyDown)
  render(<ColorSwatch value="None" onPick={vi.fn()} />)
  const swatch = screen.getByRole('button')
  fireEvent.click(swatch)
  expect(screen.getAllByRole('button').length).toBeGreaterThan(1)
  fireEvent.keyDown(swatch, { key: 'Escape' })
  expect(screen.getAllByRole('button')).toHaveLength(1)
  expect(onKeyDown).not.toHaveBeenCalled()
  fireEvent.click(swatch)
  fireEvent.pointerDown(document.body)
  expect(screen.getAllByRole('button')).toHaveLength(1)
  window.removeEventListener('keydown', onKeyDown)
})

it('names the colors in the language of the page', async () => {
  // The names are read as the page starts, so it starts once more.
  vi.resetModules()
  const { setTexts } = await import('../../../shared/i18n')
  setTexts(german.texts)
  const { ColorSwatch } = await import('../components/Common')
  const onPick = vi.fn()
  render(<ColorSwatch value="None" onPick={onPick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Farbe: Keine' }))
  expect(screen.getByRole('button', { name: 'Keine', pressed: true })).toHaveClass('color-swatch')
  fireEvent.click(screen.getByRole('button', { name: 'Rot', pressed: false }))
  expect(onPick).toHaveBeenCalledWith('Red')
  setTexts({})
})
