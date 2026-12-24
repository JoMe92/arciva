import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AiOpinion } from '../../../shared/api/ai'
import type { MetadataState } from '../../../shared/api/assets'
import RatingReasons from '../RatingReasons'
import { AI_KEY } from '../useAi'

const OPINION: AiOpinion = {
  rating: 4,
  score: 74,
  intent: 'A graphic picture of splashes on slabs.',
  parts: [
    { name: 'technique', score: 60, weight: 0.3, reason: 'The grain fits the subject.' },
    { name: 'composition', score: 85, weight: 0.4, reason: 'Rays against a strict grid.' },
    { name: 'subject', score: 74, weight: 0.3, reason: 'Almost abstract.' },
  ],
  improve: ['A little more contrast'],
  judge: 'Claude Code',
  judged_at: '2026-12-24T09:00:00Z',
}

function show(opinion: AiOpinion | null, basis?: MetadataState['rating_basis']) {
  const calls: [string, unknown][] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (!init?.method) return Response.json(opinion)
    calls.push([url, JSON.parse(init.body as string)])
    return Response.json({ enabled: true, company: 'Anthropic' })
  })
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(AI_KEY, { enabled: true, company: 'Anthropic' })
  const { container } = render(
    <QueryClientProvider client={client}>
      <RatingReasons assetId="a1" basis={basis} />
    </QueryClientProvider>
  )
  return { calls, container }
}

describe('Reasons of a rating', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows why each part has its points, and what the stars are based on', async () => {
    show(OPINION, { by: 'assistant', reason: 'You liked the pattern.', at: '2026-12-24T09:00:00Z' })
    expect(await screen.findByText('Why 4 stars?')).toBeInTheDocument()
    for (const { reason } of OPINION.parts) expect(screen.getByText(reason!)).toBeInTheDocument()
    expect(screen.getByText(/You liked the pattern/)).toBeInTheDocument()
    expect(screen.getByText('A little more contrast')).toBeInTheDocument()
    expect(screen.getByText(/Judged by Claude Code/)).toBeInTheDocument()
  })

  it('says that reasons are missing, and has the photo judged again', async () => {
    const parts = OPINION.parts.map((part) => ({ ...part, reason: null }))
    const { calls } = show({ ...OPINION, rating: 1, intent: null, parts, improve: [] })
    expect(await screen.findByText('Why 1 star?')).toBeInTheDocument()
    expect(screen.getByText(/kept no reasons/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Judge again' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0][1]).toEqual({ again: true, asset_ids: ['a1'] })
  })

  it('takes no space for a photo that nobody judged', async () => {
    const { container } = show(null)
    await new Promise((done) => setTimeout(done))
    expect(container).toBeEmptyDOMElement()
  })
})
