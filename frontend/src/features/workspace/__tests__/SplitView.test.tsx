import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SplitView } from '../components/SplitView'

afterEach(cleanup)

const open = (left: number, width: number) =>
  render(
    <SplitView photo={{ left, top: 0, width, height: 100 }} viewerWidth={400}>
      <i data-testid="before" />
    </SplitView>
  )
const line = () => screen.getByRole('slider')
const clip = () => screen.getByTestId('before').parentElement!.style.clipPath

it('starts in the middle of the photo', () => {
  open(100, 200)
  expect(line().style.left).toBe('200px')
  expect(clip()).toBe('inset(0 100px 0 0)')
})

it('stays on the screen while the photo is larger', () => {
  open(-600, 1600)
  expect(line().style.left).toBe('200px')
  expect(clip()).toBe('inset(0 800px 0 0)')
})

it('moves with the arrow keys and does not change the photo', () => {
  const next = vi.fn()
  window.addEventListener('keydown', next)
  open(0, 400)
  fireEvent.keyDown(line(), { key: 'ArrowRight' })
  expect(line().getAttribute('aria-valuenow')).toBe('55')
  expect(next).not.toHaveBeenCalled()
  window.removeEventListener('keydown', next)
})
