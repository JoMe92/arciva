import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import german from '../../../locales/de'
import { setTexts } from '../../../shared/i18n'

it('names the colors in the language of the page', async () => {
  // The names are read as the page starts.
  setTexts(german.texts)
  const { ColorSwatch } = await import('../components/Common')
  const onPick = vi.fn()
  render(<ColorSwatch value="None" onPick={onPick} />)
  fireEvent.click(screen.getByRole('button', { name: 'Farbe: Keine' }))
  fireEvent.click(screen.getByRole('button', { name: 'Rot' }))
  expect(onPick).toHaveBeenCalledWith('Red')
  setTexts({})
})
