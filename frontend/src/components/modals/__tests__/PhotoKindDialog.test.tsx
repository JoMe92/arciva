import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import PhotoKindDialog from '../PhotoKindDialog'

it('starts with the kind that all photos have, and saves another one', async () => {
  const onChange = vi.fn(async () => {})
  const onClose = vi.fn()
  render(
    <PhotoKindDialog
      count={2}
      kinds={['document', 'document']}
      onChange={onChange}
      onClose={onClose}
    />
  )
  expect(screen.getByLabelText('Document')).toBeChecked()
  fireEvent.click(screen.getByLabelText('Let Arciva find it out again'))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(onChange).toHaveBeenCalledWith(null)
})

it('asks first if the photos have several kinds, and stays open after an error', async () => {
  const onClose = vi.fn()
  render(
    <PhotoKindDialog
      count={2}
      kinds={[null, 'screenshot']}
      onChange={() => Promise.reject(new Error('No connection.'))}
      onClose={onClose}
    />
  )
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  fireEvent.click(screen.getByLabelText('Note'))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
  expect(onClose).not.toHaveBeenCalled()
})
