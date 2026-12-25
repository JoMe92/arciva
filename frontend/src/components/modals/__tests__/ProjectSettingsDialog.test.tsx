import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { Project } from '../../../features/projects/types'
import ProjectSettingsDialog from '../ProjectSettingsDialog'

const PROJECT = {
  id: 'p1',
  title: 'Lisbon',
  blurb: '',
  client: 'Unassigned',
  tags: [],
  source: 'api',
} as unknown as Project

const open = (onSave = vi.fn().mockResolvedValue(undefined)) => {
  const onClose = vi.fn()
  const onRequestDelete = vi.fn()
  render(
    <ProjectSettingsDialog
      open
      project={PROJECT}
      onClose={onClose}
      onSave={onSave}
      archived={false}
      onArchive={vi.fn()}
      onUnarchive={vi.fn()}
      existingTags={[]}
      onSelectCover={vi.fn()}
      onRequestDelete={onRequestDelete}
    />
  )
  return { onSave, onClose, onRequestDelete }
}
const rename = (title: string) =>
  fireEvent.change(screen.getByLabelText('Project name'), { target: { value: title } })

it('saves by itself and says so', async () => {
  const { onSave, onClose } = open()
  rename('Porto')
  expect(await screen.findByText('Saved', undefined, { timeout: 3000 })).toBeInTheDocument()
  expect(onSave).toHaveBeenCalledOnce()
  expect(onSave.mock.calls[0][0]).toMatchObject({ id: 'p1', title: 'Porto' })
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  // Nothing has changed since then.
  expect(onSave).toHaveBeenCalledOnce()
})

it('saves the last change when it is closed', async () => {
  const { onSave, onClose } = open()
  rename('Porto')
  fireEvent.click(screen.getByRole('button', { name: /^Close/ }))
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(onSave.mock.calls[0][0]).toMatchObject({ title: 'Porto' })
})

it('does not save anything if nothing was changed', async () => {
  const { onSave, onClose } = open()
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(onSave).not.toHaveBeenCalled()
})

it('stays open with what was typed if saving fails', async () => {
  const { onClose } = open(vi.fn().mockRejectedValue(new Error('No connection')))
  rename('Porto')
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No connection')
  expect(onClose).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Project name')).toHaveValue('Porto')
  fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(onClose).toHaveBeenCalled()
})

it('needs a name', async () => {
  const { onSave, onClose } = open()
  rename(' ')
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Project name is required')
  expect(onSave).not.toHaveBeenCalled()
  expect(onClose).not.toHaveBeenCalled()
})

it('saves a new name first, and deletes the project by that name', async () => {
  const { onSave, onClose, onRequestDelete } = open()
  rename('Porto ')
  fireEvent.click(screen.getByRole('button', { name: 'Delete…' }))
  await waitFor(() => expect(onRequestDelete).toHaveBeenCalled())
  expect(onRequestDelete.mock.calls[0][0]).toMatchObject({ id: 'p1', title: 'Porto' })
  expect(onSave.mock.calls[0][0]).toMatchObject({ title: 'Porto' })
  expect(onClose).toHaveBeenCalledOnce()
})
