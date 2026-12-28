import { act, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createShared } from '../../../shared/hooks/useShared'
import { LiveDetailView, LiveGridView, type LiveEdits } from '../components/LiveViews'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'

const detail = vi.fn()
const grid = vi.fn()
vi.mock('../components/Views', () => ({
  DetailView: (props: object) => {
    detail(props)
    return null
  },
  GridView: (props: object) => {
    grid(props)
    return null
  },
}))

const withExposure = (exposure: number): QuickFixState => {
  const state = createDefaultQuickFixState()
  return { ...state, exposure: { ...state.exposure, exposure } }
}
const saved = withExposure(0.1)
const live = withExposure(0.7)
const other = withExposure(0.3)
const drawn = vi.fn()
let edits: LiveEdits
const setLive = (next: ReturnType<LiveEdits['get']>) => edits.set(next)

/** Stands for the workspace, with all of its panels. */
function Workspace(props: { uncropped?: boolean }) {
  drawn()
  return (
    <>
      <p>panels</p>
      <LiveDetailView
        {...({ items: [], index: 0 } as unknown as ComponentProps<typeof LiveDetailView>)}
        live={edits}
        assetId="open"
        saved={saved}
        shown={saved}
        uncropped={Boolean(props.uncropped)}
      />
      <LiveGridView
        {...({ items: [], size: 1 } as unknown as ComponentProps<typeof LiveGridView>)}
        live={edits}
        assetId="open"
        savedOf={(id) => (id === 'open' ? saved : other)}
        togetherWith={(id, state) => (id === 'together' ? state : other)}
      />
    </>
  )
}
const start = (props = {}) => {
  edits = createShared<ReturnType<LiveEdits['get']>>(null)
  return render(<Workspace {...props} />)
}
const shown = () => detail.mock.lastCall![0]
const tile = (id: string) => grid.mock.lastCall![0].adjustmentsOf(id)

describe('photos while a slider moves', () => {
  beforeEach(() => vi.clearAllMocks())

  it('follow the slider, without drawing the rest of the workspace again', () => {
    start()
    expect(screen.getByText('panels')).toBeInTheDocument()
    expect(shown()).toMatchObject({ quickFixState: saved, adjusting: false, gridShown: false })
    act(() => setLive({ assetId: 'open', state: live }))
    expect(shown()).toMatchObject({ quickFixState: live, adjusting: true, gridShown: false })
    expect([tile('open'), tile('together'), tile('alone')]).toEqual([live, live, other])
    expect(drawn).toHaveBeenCalledTimes(1)
    act(() => setLive(null))
    expect(shown()).toMatchObject({ quickFixState: saved, adjusting: false })
    expect(tile('open')).toBe(saved)
  })

  it('do not take the values of a photo that was open before', () => {
    start()
    act(() => setLive({ assetId: 'before', state: live }))
    expect(shown()).toMatchObject({ quickFixState: saved, adjusting: false })
    expect(tile('open')).toBe(saved)
  })

  it('show straight lines while the perspective changes, and the edge of a film', () => {
    start({ uncropped: true })
    const state = {
      ...live,
      geometry: { ...live.geometry, vertical: 0.4 },
      crop: { ...live.crop, rect: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 } },
    }
    act(() => setLive({ assetId: 'open', state }))
    expect(shown().gridShown).toBe(true)
    expect(shown().quickFixState.crop.rect).toBeNull()
  })
})
