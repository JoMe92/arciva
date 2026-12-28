import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ComponentProps,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { createDefaultQuickFixState, geometryEqual, type QuickFixState } from '../quickFixState'
import { DetailView, GridView } from './Views'

/**
 * The edits while a slider moves. They change with every step, and only the photos show them. So
 * they are here and not in the workspace, which would draw all of its panels again each time.
 */
type LiveEdits = { assetId: string | null; state: QuickFixState } | null

const LiveContext = createContext<LiveEdits>(null)
const SetLiveContext = createContext<Dispatch<SetStateAction<LiveEdits>>>(() => {})

export function LiveEditsProvider({ children }: { children: ReactNode }) {
  const [live, setLive] = useState<LiveEdits>(null)
  return (
    <SetLiveContext.Provider value={setLive}>
      <LiveContext.Provider value={live}>{children}</LiveContext.Provider>
    </SetLiveContext.Provider>
  )
}

/** Always the same function, so it does not draw a component again. */
export const useSetLiveEdits = () => useContext(SetLiveContext)

const NO_EDITS = createDefaultQuickFixState()

type LiveDetailViewProps = Omit<
  ComponentProps<typeof DetailView>,
  'quickFixState' | 'adjusting' | 'gridShown'
> & {
  assetId: string | null
  /** The edits as they are saved. */
  saved: QuickFixState | null
  /** What to show of them while no slider moves. */
  shown: QuickFixState | null
  /** Without the crop, for tools that need the edge of the film. */
  uncropped: boolean
}

/** The open photo, which follows a slider at once. */
export function LiveDetailView({
  assetId,
  saved,
  shown,
  uncropped,
  ...props
}: LiveDetailViewProps) {
  const live = useContext(LiveContext)
  const moving = live?.assetId === assetId ? (live?.state ?? null) : null
  const edits = assetId ? (moving ?? shown) : null
  const state = useMemo(
    () => (uncropped && edits ? { ...edits, crop: NO_EDITS.crop } : edits),
    [edits, uncropped]
  )
  return (
    <DetailView
      {...props}
      quickFixState={state}
      adjusting={Boolean(moving)}
      // A slider changes the perspective right now, so straight lines help.
      gridShown={Boolean(moving && !geometryEqual(moving.geometry, (saved ?? NO_EDITS).geometry))}
    />
  )
}

type LiveGridViewProps = Omit<ComponentProps<typeof GridView>, 'adjustmentsOf'> & {
  assetId: string | null
  savedOf: (photoId: string) => QuickFixState | null
  /** The edits of another photo that changes with the open one. */
  togetherWith: (photoId: string, live: QuickFixState) => QuickFixState | null
}

/** A slider that is moved changes all photos it will apply to. */
export function LiveGridView({ assetId, savedOf, togetherWith, ...props }: LiveGridViewProps) {
  const live = useContext(LiveContext)
  const moving = assetId && live?.assetId === assetId ? live.state : null
  const adjustmentsOf = useCallback(
    (id: string) => {
      if (!moving) return savedOf(id)
      return id === assetId ? moving : togetherWith(id, moving)
    },
    [assetId, moving, savedOf, togetherWith]
  )
  return <GridView {...props} adjustmentsOf={adjustmentsOf} />
}
