import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeAll, expect, it, vi } from 'vitest'
import { DetailView, GridView, ThumbCaption } from '../components/Views'
import type { Photo } from '../types'
import { noteMobileData, resetMobileData, startMobileData } from '../../../shared/mobileData'
import type { MobileDataStatus } from '../../../shared/offline'

const photo = (id: string, values: Partial<Photo> = {}) =>
  ({
    id,
    name: `${id}.jpg`,
    type: 'JPEG',
    tag: 'None',
    status: 'READY',
    thumbSrc: `/${id}.jpg`,
    ...values,
  }) as Photo
const PHOTOS = [
  photo('good'),
  photo('failed', { status: 'ERROR', thumbSrc: null }),
  photo('missing', { status: 'MISSING_SOURCE', thumbSrc: null }),
]
const strip = (items: Photo[]) => <DetailView items={items} index={0} setIndex={vi.fn()} />

// jsdom has no layout and cannot scroll.
beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as typeof Element.prototype.scrollTo
})

it('marks photos in the film strip that could not be processed, and loads nothing', () => {
  render(strip(PHOTOS))
  for (const name of ['failed', 'missing']) {
    const button = screen.getByRole('button', {
      name: `View ${name}.jpg, could not be processed`,
    })
    expect(within(button).getByLabelText('Could not be processed')).toBeInTheDocument()
    expect(button.querySelector('img')).toBeNull()
  }
  const good = screen.getByRole('button', { name: 'View good.jpg' })
  expect(within(good).queryByText('Error')).toBeNull()
  expect(good.querySelector('img')).toHaveAttribute('src', '/good.jpg')
})

it('says it in the large view, also when the import itself has ended', () => {
  const damaged = photo('damaged', { metadataWarnings: ['DERIVATIVES_FAILED'], thumbSrc: null })
  render(strip([damaged]))
  expect(screen.getByText(/may be damaged/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /damaged.jpg, could not be processed/ })).toBeVisible()
})

it('says that a photo never arrived instead of that it is being prepared', () => {
  const left = photo('left', {
    status: 'UPLOADING',
    metadataWarnings: ['NOT_UPLOADED'],
    thumbSrc: null,
  })
  render(strip([left]))
  expect(screen.getByRole('button', { name: 'View left.jpg, not uploaded' })).toBeVisible()
  expect(screen.getByText(/Import the file again/)).toBeInTheDocument()
  expect(screen.queryByText(/being prepared/)).toBeNull()
  expect(screen.queryByText('Could not be read')).toBeNull()

  cleanup()
  const { rerender } = render(<ThumbCaption p={left} />)
  expect(screen.getByLabelText('Not uploaded')).toBeInTheDocument()
  expect(screen.queryByText('Processing')).toBeNull()
  // The same file was chosen again and is on its way.
  rerender(<ThumbCaption p={{ ...left, metadataWarnings: [] }} />)
  expect(screen.getByText('Processing')).toBeInTheDocument()
})

it('shows the placeholder for a picture that is gone, until there is another one', () => {
  const { rerender } = render(strip([photo('gone')]))
  const button = screen.getByRole('button', { name: 'View gone.jpg' })
  fireEvent.error(button.querySelector('img')!)
  expect(button.querySelector('img')).toBeNull()
  expect(within(button).getByRole('img', { name: 'gone.jpg, no picture yet' })).toBeInTheDocument()

  rerender(strip([photo('gone')]))
  expect(button.querySelector('img')).toBeNull()
  rerender(strip([photo('gone', { thumbSrc: '/gone.jpg?v=2' })]))
  expect(button.querySelector('img')).toHaveAttribute('src', '/gone.jpg?v=2')
})

it('tries a picture again that arrives later, or once there is Wi-Fi', () => {
  const saving: MobileDataStatus = {
    network: 'metered',
    saver: false,
    choice: 'lists',
    limitBytes: 0,
    state: 'saving',
    reason: 'metered',
    used: { total: 0, pictures: 0, uploads: 0 },
    allowed: null,
  }
  const path = '/v1/later.jpg'
  const picture = () => screen.getByRole('button', { name: 'View later.jpg' }).querySelector('img')
  const app = window as Window & { Capacitor?: unknown }
  app.Capacitor = { isNativePlatform: () => true, nativePromise: () => new Promise(() => {}) }
  startMobileData()
  render(strip([photo('later', { thumbSrc: path })]))
  fireEvent.error(picture()!)
  expect(picture()).toBeNull()
  act(() => {
    window.dispatchEvent(Object.assign(new Event('arciva:pictures'), { paths: [path] }))
  })
  expect(picture()).toHaveAttribute('src', path)

  act(() => noteMobileData(saving))
  if (picture()) fireEvent.error(picture()!)
  expect(picture()).toBeNull()
  act(() => noteMobileData({ ...saving, network: 'free', state: 'full', reason: null }))
  expect(picture()).toHaveAttribute('src', path)
  resetMobileData()
  delete (window as Window & { Capacitor?: unknown }).Capacitor
})

it.each([false, true])('marks them in the grid (compact: %s)', (compact) => {
  render(<GridView items={PHOTOS} size={100} onOpen={vi.fn()} compact={compact} />)
  expect(screen.getAllByText('Error')).toHaveLength(compact ? 2 : 1)
})

it('does not call a photo damaged that is only too large', () => {
  const metadataWarnings = ['DERIVATIVES_FAILED', 'TOO_LARGE']
  render(strip([photo('huge', { metadataWarnings, thumbSrc: null })]))
  expect(screen.getByText(/The file is not damaged/)).toBeInTheDocument()
})
