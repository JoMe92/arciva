import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePhotoTexts } from '../../shared/hooks/usePhotoTexts'
import PhotoTextsDialog from '../modals/PhotoTextsDialog'

const notify = vi.fn()
const onClose = vi.fn()

function Texts({ ids }: { ids: string[] }) {
  const change = usePhotoTexts({ refresh: () => {}, notify })
  return (
    <PhotoTextsDialog photoIds={ids} onChange={(what) => change(ids, what)} onClose={onClose} />
  )
}

const show = (ids: string[]) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Texts ids={ids} />
    </QueryClientProvider>
  )
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const saveButton = () => screen.getByRole('button', { name: 'Save' })

describe('texts of photos', () => {
  const bodies: Record<string, unknown>[] = []
  const answer = (changed: unknown, status = 200) =>
    vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
      if (!init?.body)
        return Response.json({ title: 'Pier', description: 'Evening', keywords: ['Sea', 'Boat'] })
      bodies.push(JSON.parse(String(init.body)))
      return Response.json(changed, { status })
    })

  afterEach(() => {
    cleanup()
    bodies.length = 0
    vi.clearAllMocks()
    vi.unstubAllGlobals()
  })

  it('sends only what is different, and takes it back', async () => {
    const texts = { keywords: ['Sea', 'Sylt'] }
    answer([{ asset_id: 'a', texts, previous: {} }])
    show(['a'])
    expect(await screen.findByLabelText('Title')).toHaveValue('Pier')
    expect(saveButton()).toBeDisabled()
    type('Keywords', 'Sea,  Sylt ,')
    fireEvent.click(saveButton())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodies).toEqual([{ asset_ids: ['a'], keywords: ['Sea', 'Sylt'] }])

    const { message, step } = notify.mock.calls[0][0]
    expect(message).toBe('Texts of 1 photo changed.')
    await step.undo()
    expect(bodies[1]).toEqual({ photos: [{ asset_id: 'a', texts: {} }] })
  })

  it('leaves empty fields of several photos alone', async () => {
    answer([])
    show(['a', 'b'])
    type('Copyright', '© Me')
    type('Add keywords', 'Sylt; Sea')
    type('Remove keywords', 'Boat')
    fireEvent.click(saveButton())
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(bodies).toEqual([
      {
        asset_ids: ['a', 'b'],
        copyright: '© Me',
        add_keywords: ['Sylt', 'Sea'],
        remove_keywords: ['Boat'],
      },
    ])
  })

  it('stays open with the reason if saving fails', async () => {
    answer({ detail: 'Not possible' }, 422)
    show(['a', 'b'])
    type('Title', 'Pier')
    fireEvent.click(saveButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('Not possible')
    expect(onClose).not.toHaveBeenCalled()
  })
})
