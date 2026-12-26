import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePhotoDates } from '../../shared/hooks/usePhotoDates'
import PhotoDateDialog from '../modals/PhotoDateDialog'

const flags = { chosen: true, previous: null, previous_chosen: false }
const notify = vi.fn()
const onClose = vi.fn()

function Dates({ ids, takenAt }: { ids: string[]; takenAt?: string }) {
  const change = usePhotoDates({ refresh: () => {}, notify })
  return (
    <PhotoDateDialog
      count={ids.length}
      takenAt={takenAt}
      onChange={(what) => change(ids, what)}
      onClose={onClose}
    />
  )
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

describe('capture date', () => {
  const bodies: Record<string, unknown>[] = []
  const answer = (respond: () => Response) =>
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)))
      return respond()
    })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    bodies.length = 0
  })

  it('sets a date and restores the previous one', async () => {
    const changed = { asset_id: 'a', ...flags, taken_at: '1998-07-12T12:00:00Z' }
    answer(() => Response.json([changed]))
    render(<Dates ids={['a']} />)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    type('Date', '1998-07-12')
    save()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodies[0]).toEqual({ asset_ids: ['a'], taken_at: '1998-07-12T12:00:00' })
    const { message, step } = notify.mock.calls[0][0]
    expect(message).toBe('Date of 1 photo changed.')
    await step.undo()
    expect(bodies[1]).toEqual({ dates: [{ asset_id: 'a', taken_at: null, chosen: false }] })
  })

  it('moves dates and tells which photos have none', async () => {
    answer(() => Response.json([{ asset_id: 'a', taken_at: 'x', previous: 'y' }]))
    render(<Dates ids={['a', 'b']} takenAt="2024-03-31T01:30:00Z" />)
    fireEvent.click(screen.getByLabelText('Move'))
    fireEvent.click(screen.getByRole('radio', { name: 'Earlier' }))
    type('Hours', '1')
    type('Minutes', '5')
    expect(screen.getByText(/becomes/).textContent).toMatch(/12:25|00:25/)
    save()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodies[0]).toEqual({ asset_ids: ['a', 'b'], shift_seconds: -3900 })
    expect(notify.mock.calls[0][0].message).toBe(
      'Date of 1 photo changed. 1 photo without a date stayed the same.'
    )
  })

  it('offers undo if only the other file of a pair changed', async () => {
    answer(() => Response.json([{ asset_id: 'raw', ...flags, taken_at: 'x' }]))
    render(<Dates ids={['jpeg']} />)
    type('Date', '1998-07-12')
    save()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const { message, step } = notify.mock.calls[0][0]
    expect(message).toBe('Date of 1 photo changed.')
    await step.undo()
    expect(bodies[1]).toEqual({ dates: [{ asset_id: 'raw', taken_at: null, chosen: false }] })
  })

  it('stays open with the reason if it fails', async () => {
    answer(() => Response.json({ detail: 'The disk is full.' }, { status: 500 }))
    render(<Dates ids={['a']} takenAt="2024-03-31T01:30:00Z" />)
    fireEvent.click(screen.getByLabelText('From file'))
    save()
    expect(await screen.findByText('The disk is full.')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })
})
