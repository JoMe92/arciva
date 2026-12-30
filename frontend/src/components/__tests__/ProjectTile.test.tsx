import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { noteMobileData, resetMobileData } from '../../shared/mobileData'
import type { MobileDataStatus } from '../../shared/offline'
import ProjectTile from '../ProjectTile'
import type { Project } from '../../features/projects/types'

const project: Project = {
  id: 'p1',
  title: 'Alps',
  client: 'Unassigned',
  aspect: 'portrait',
  assetCount: 1,
}

it('opens the project, and a menu with three dots', () => {
  const onOpen = vi.fn()
  const onSelect = vi.fn()
  render(
    <ProjectTile
      project={project}
      onOpen={onOpen}
      menuItems={[{ key: 'settings', label: 'Project settings', onSelect }]}
    />
  )
  expect(screen.getByText('1 photo')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Open Alps' })).toHaveAccessibleDescription('1 photo')

  const dots = screen.getByRole('button', { name: 'Actions for Alps' })
  // Its border would touch the one of the tile.
  expect(dots).toHaveClass('icon-button--plain')
  fireEvent.click(dots)
  fireEvent.click(screen.getByRole('menuitem', { name: 'Project settings' }))
  expect(onSelect).toHaveBeenCalledOnce()
  expect(onOpen).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Open Alps' }))
  expect(onOpen).toHaveBeenCalledWith('p1')
})

it('says when only the photos of this phone are counted', () => {
  const show = (more: Partial<Project>) => (
    <ProjectTile project={{ ...project, ...more }} here={1} onOpen={vi.fn()} menuItems={[]} />
  )
  const { rerender } = render(show({ serverMissing: true }))
  // Cut off, it would look like the number of all photos.
  expect(screen.getByText('1 photo on this phone')).not.toHaveClass('truncate')
  rerender(show({ assetCount: 3 }))
  expect(screen.getByText('3 photos · 1 on this phone')).toBeInTheDocument()
})

afterEach(() => {
  resetMobileData()
  delete (window as Window & { Capacitor?: unknown }).Capacitor
})

it('shows no broken cover if the picture may not be loaded', async () => {
  // Only the small picture of the first project is on this phone.
  const nativePromise = vi.fn(async () => ({ here: ['/v1/here.jpg'] }))
  Object.assign(window, { Capacitor: { isNativePlatform: () => true, nativePromise } })
  noteMobileData({ state: 'saving', reason: 'metered' } as MobileDataStatus)
  const tile = (name: string) => (
    <ProjectTile
      project={
        {
          ...project,
          id: name,
          previewImages: [{ url: `/v1/${name}.jpg`, srcSet: `/v1/${name}-large.jpg 512w` }],
        } as Project
      }
      onOpen={vi.fn()}
      menuItems={[]}
    />
  )
  const { container } = render([
    <div key="a">{tile('here')}</div>,
    <div key="b">{tile('gone')}</div>,
  ])
  expect(await screen.findAllByTitle('Not on this phone')).toHaveLength(1)
  const pictures = [...container.querySelectorAll('img')]
  expect(pictures.map((picture) => picture.getAttribute('src'))).toEqual(['/v1/here.jpg'])
  // The larger one is not here.
  expect(pictures[0]).not.toHaveAttribute('srcset')

  act(() => noteMobileData({ state: 'full', reason: null } as MobileDataStatus))
  expect(screen.queryByTitle('Not on this phone')).toBeNull()
  expect(container.querySelectorAll('img')).toHaveLength(2)
  expect(container.querySelector('img')).toHaveAttribute('srcset')
})
