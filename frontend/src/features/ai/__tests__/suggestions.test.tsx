import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CullingBar } from '../../workspace/components/MobileComponents'
import MeaningSearchBar from '../MeaningSearchBar'
import { acceptedMessage, openSuggestion, shownStars } from '../suggestions'
import { AI_KEY } from '../useAi'
import { useMeaningSearch } from '../useMeaningSearch'

const PHOTO = { id: 'one', rating: 0, picked: false, rejected: false }
const SUGGESTION = { rating: 4, pick: true }

describe('suggestions', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('end once the user has decided', () => {
    const all = { one: SUGGESTION }
    expect(openSuggestion(PHOTO, all)).toBe(SUGGESTION)
    expect(openSuggestion({ ...PHOTO, rating: 1 }, all)).toBeNull()
    expect(openSuggestion({ ...PHOTO, rejected: true }, all)).toBeNull()
    expect(openSuggestion({ ...PHOTO, id: 'two' }, all)).toBeNull()
  })

  it('count as stars until the user has decided', () => {
    const all = { one: SUGGESTION }
    expect(shownStars(PHOTO, all)).toBe(4)
    expect(shownStars({ ...PHOTO, rating: 2 }, all)).toBe(2)
    expect(shownStars({ ...PHOTO, picked: true }, all)).toBe(0)
    expect(shownStars({ ...PHOTO, id: 'two' }, all)).toBe(0)
  })

  it('are only taken over when asked to', () => {
    const use = vi.fn()
    const change = vi.fn()
    const culling = { rating: 0 as const, picked: false, rejected: false, tag: 'None' as const }
    render(
      <CullingBar
        value={culling}
        suggestion={SUGGESTION}
        suggested={1}
        onUseSuggestion={use}
        onChange={change}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'AI suggests 4 stars and a pick. Use it' }))
    expect(use).toHaveBeenCalledTimes(1)
    expect(change).not.toHaveBeenCalled()
  })

  it('tell what happened', () => {
    expect(acceptedMessage({ links: ['a'], photos: 1, kept: 2, without_project: 0 })).toBe(
      'AI rating used for 1 photo. Your own rating stays for 2 photos.'
    )
  })

  it('search by meaning when asked, and go back to words while typing', async () => {
    const client = new QueryClient()
    client.setQueryData(AI_KEY, { enabled: true, can_search: true, done: 3 })
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
      if (!init?.body) return Response.json({ enabled: true, can_search: true, done: 3 })
      bodies.push(JSON.parse(`${init.body}`))
      return Response.json({ photos: ['one'], searched: 3 })
    })
    const Search = () => {
      const [search, setSearch] = useState('Urlaub am Meer')
      return (
        <>
          <input value={search} onChange={(event) => setSearch(event.target.value)} />
          <MeaningSearchBar meaning={useMeaningSearch(search)} />
        </>
      )
    }
    render(
      <QueryClientProvider client={client}>
        <Search />
      </QueryClientProvider>
    )
    expect(bodies).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Search by meaning' }))
    expect(await screen.findByText('Best matches first')).toBeTruthy()
    expect(bodies).toEqual([{ question: 'Urlaub am Meer' }])
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Urlaub am Berg' } })
    expect(screen.getByRole('button', { name: 'Search by meaning' })).toBeTruthy()
    expect(bodies).toHaveLength(1)
  })

  it('says when a search at the limit is worth another try', async () => {
    const client = new QueryClient()
    client.setQueryData(AI_KEY, { enabled: true, can_search: true, done: 3 })
    vi.stubGlobal('fetch', async (_: string, init?: RequestInit) =>
      init?.body
        ? Response.json(
            { detail: 'The 5-hour limit is reached.' },
            { status: 503, headers: { 'Retry-After': '60' } }
          )
        : Response.json({ enabled: true, can_search: true, done: 3 })
    )
    const Search = () => <MeaningSearchBar meaning={useMeaningSearch('Meer')} />
    render(
      <QueryClientProvider client={client}>
        <Search />
      </QueryClientProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Search by meaning' }))
    expect(await screen.findByText(/^The 5-hour limit is reached\. It ends /)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it.each([
    [true, 1],
    [false, 0],
  ])('searches without matching words by itself: %s', async (searches_by_itself, asked) => {
    const client = new QueryClient()
    client.setQueryData(AI_KEY, { enabled: true, can_search: true, done: 3, searches_by_itself })
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
      if (init?.body) bodies.push(init.body)
      return Response.json(
        init?.body
          ? { photos: ['one'] }
          : { enabled: true, can_search: true, done: 3, searches_by_itself }
      )
    })
    const Search = () => (
      <MeaningSearchBar meaning={useMeaningSearch('Kunstwerk an der Wand', undefined, false)} />
    )
    render(
      <QueryClientProvider client={client}>
        <Search />
      </QueryClientProvider>
    )
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(bodies).toHaveLength(asked)
    if (!asked) return
    // Going back to words is respected.
    fireEvent.click(await screen.findByRole('button', { name: 'Search for words' }))
    await new Promise((resolve) => setTimeout(resolve, 900))
    expect(screen.getByRole('button', { name: 'Search by meaning' })).toBeTruthy()
  })
})
