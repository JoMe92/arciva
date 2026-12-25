import { useCallback, useEffect, useRef, useState } from 'react'
import {
  readColorChart,
  type ChartEdition,
  type ChartQuestion,
  type ColorChart,
  type Corners,
} from '../../shared/api/colorProfiles'
import { t } from '../../shared/i18n'

/** While corners are dragged, the server is only asked when they rest. */
const REST_MS = 250

/** Reads the color chart in a photo, and again when the user corrects something. */
export function useColorChart(
  assetId: string,
  role: NonNullable<ChartQuestion['role']>,
  film?: object | null
) {
  const [edition, setEditionState] = useState<ChartEdition>('current')
  const [chart, setChart] = useState<ColorChart | null>(null)
  const [corners, setCornersState] = useState<Corners | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchedCloser, setSearchedCloser] = useState(false)
  const running = useRef<AbortController | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const filmRef = useRef(film)

  const ask = useCallback(
    async (question: ChartQuestion) => {
      clearTimeout(timer.current)
      running.current?.abort()
      const controller = new AbortController()
      running.current = controller
      setBusy(true)
      setError(null)
      try {
        const answer = await readColorChart(
          assetId,
          { ...question, role, ...(filmRef.current ? { film: filmRef.current } : {}) },
          controller.signal
        )
        if (controller.signal.aborted) return
        setChart(answer)
        if (answer.corners) setCornersState(answer.corners)
      } catch (reason) {
        if (controller.signal.aborted) return
        setChart(null)
        setError(reason instanceof Error ? reason.message : t('The photo could not be read.'))
      }
      setBusy(false)
    },
    [assetId, role]
  )

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first question to the server
    void ask({})
    return () => {
      clearTimeout(timer.current)
      running.current?.abort()
    }
  }, [ask])

  /** The user knows better where the chart is. */
  const setCorners = (next: Corners) => {
    setCornersState(next)
    running.current?.abort()
    clearTimeout(timer.current)
    setBusy(true)
    timer.current = setTimeout(() => void ask({ edition, corners: next }), REST_MS)
  }

  const setEdition = (next: ChartEdition) => {
    setEditionState(next)
    void ask({ edition: next, corners })
  }

  const search = (closer: boolean) => {
    setSearchedCloser(closer)
    void ask({ edition, closer })
  }

  return {
    chart,
    corners,
    setCorners,
    edition,
    setEdition,
    busy,
    error,
    search,
    searchedCloser,
  }
}

export type ColorChartState = ReturnType<typeof useColorChart>
