import { renderHook, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import de from '../../../locales/de'
import { setTexts } from '../../../shared/i18n'
import { useMap } from '../components/useMap'

afterEach(() => {
  setTexts({})
  vi.unstubAllGlobals()
})

it('names both Leaflet zoom controls in the language of the photo library', () => {
  setTexts(de.texts)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
  const element = document.createElement('div')
  const ref = { current: element }
  const { unmount } = renderHook(() =>
    useMap(ref, { url: '/tiles/{z}/{x}/{y}', attribution: '' }, (map) => {
      map.setView([48, 11], 4)
    })
  )
  for (const name of ['Vergrößern', 'Verkleinern'])
    expect(within(element).getByRole('button', { name })).toHaveAttribute('title', name)
  unmount()
})
