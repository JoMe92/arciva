import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import SegmentedChoice from '../../../components/SegmentedChoice'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import { trapTab } from '../../../shared/trapTab'
import { AgentButton } from '../../agent/Agent'
import { useNarrowPage } from '../../agent/agentSize'
import { useAgentOpen, useTellAgent } from '../../agent/agentStore'
import { onPhotoId } from '../../../shared/library'
import { WHOLE } from '../../hub/components/ZoomablePhoto'
import type { QuickFixState } from '../quickFixState'
import type { Photo } from '../types'
import ProjectPhoto from './ProjectPhoto'
import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon } from './icons'
import { t } from '../../../shared/i18n'

const SECONDS = [3, 5, 10, 20]
const TIMES = SECONDS.map((value) => ({ value: String(value), label: `${value} s` }))
const SECONDS_KEY = 'slideshow-seconds'
/** The controls leave the photo alone after this time. */
const CONTROLS_MS = 3000

function savedSeconds(): number {
  try {
    const saved = Number(window.localStorage.getItem(SECONDS_KEY))
    return SECONDS.includes(saved) ? saved : 5
  } catch {
    return 5
  }
}

/** Shows photos one after the other on the whole screen, from the start again at the end. */
export function Slideshow({
  photos,
  complete = true,
  startId,
  adjustments,
  onClose,
}: {
  photos: Photo[]
  /** False while more photos may come. */
  complete?: boolean
  startId?: string
  adjustments: Record<string, QuickFixState | undefined>
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [currentId, setCurrentId] = useState(startId ?? photos[0].id)
  const [lastId, setLastId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(true)
  const [seconds, setSeconds] = useState(savedSeconds)
  const [view, setView] = useState(WHOLE)
  const [awake, setAwake] = useState(true)
  const [controlFocused, setControlFocused] = useState(false)
  /** Counts what the user does, so that the controls stay for a while after it. */
  const [activity, setActivity] = useState(0)

  // The list grows while the photos of a large project are loaded.
  const index = Math.max(
    0,
    photos.findIndex((photo) => photo.id === currentId)
  )
  const count = photos.length
  const current = photos[index]
  const previous = photos[(index - 1 + count) % count]
  const next = photos[(index + 1) % count]
  const several = count > 1
  const asking = useAgentOpen()
  // Tab can also enter the slideshow from the assistant beside it.
  const controls = awake || controlFocused || asking
  const { compact } = useCompactLayout()
  const narrow = useNarrowPage()
  // The assistant works on the server, which does not know photos of the phone.
  useTellAgent({ photo_id: current.onPhone ? undefined : current.id, label: current.name }, 'over')

  useEffect(
    () =>
      onPhotoId(({ from, to }) => {
        setCurrentId((shown) => (shown === from ? to : shown))
        setLastId((shown) => (shown === from ? to : shown))
      }),
    []
  )

  const show = (photo: Photo) => {
    setLastId(current.id)
    setCurrentId(photo.id)
    setView(WHOLE)
  }
  const wake = useCallback(() => {
    setAwake(true)
    setActivity((value) => value + 1)
  }, [])

  // Nobody wants to lose the place that is being looked at.
  // Nor the photo that a question is about.
  const running = playing && several && view.zoom <= 1.001 && !asking
  const nextId = next.id
  const shownId = current.id
  useEffect(() => {
    if (!running) return
    const timer = setTimeout(() => {
      setLastId(shownId)
      setCurrentId(nextId)
      setView(WHOLE)
    }, seconds * 1000)
    return () => clearTimeout(timer)
  }, [running, seconds, shownId, nextId])

  useEffect(() => {
    if (!running || !awake || controlFocused) return
    const timer = setTimeout(() => setAwake(false), CONTROLS_MS)
    return () => clearTimeout(timer)
  }, [running, awake, controlFocused, activity])

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => before?.focus({ preventScroll: true })
  }, [])

  const latestOnClose = useRef(onClose)
  useEffect(() => {
    latestOnClose.current = onClose
  })
  const closed = useRef(false)
  /** Only once, as closing goes one step back in the history. */
  const close = useCallback(() => {
    if (closed.current) return
    closed.current = true
    latestOnClose.current()
  }, [])
  useEffect(() => {
    // Not offered by the iPhone, where the slideshow fills the window instead.
    void document.documentElement.requestFullscreen?.()?.catch(() => undefined)
    // Escape leaves the full screen without telling the page about the key.
    const handleChange = () => {
      if (!document.fullscreenElement) close()
    }
    document.addEventListener('fullscreenchange', handleChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleChange)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    }
  }, [close])

  useEffect(() => {
    if (!running) return
    let lock: Promise<WakeLockSentinel | undefined> | undefined
    const keepOn = () => {
      // The browser lets go of the screen whenever the page is hidden.
      if (document.visibilityState === 'visible')
        lock = navigator.wakeLock?.request('screen').catch(() => undefined)
    }
    keepOn()
    document.addEventListener('visibilitychange', keepOn)
    return () => {
      document.removeEventListener('visibilitychange', keepOn)
      void lock?.then((held) => held?.release())
    }
  }, [running])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    // The shortcuts of the project are for the photos behind.
    event.stopPropagation()
    // Remove inert before trapTab or the browser tries to focus a control.
    if (event.key === 'Tab' && !controls) flushSync(wake)
    else wake()
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const onControl = (event.target as HTMLElement).closest('button, input')
    // There the arrow keys choose the time.
    const onTime = (event.target as HTMLElement).closest('input')
    if (event.key === 'Escape') close()
    else if (event.key === ' ' && !onControl) setPlaying((value) => !value)
    else if (event.key === 'ArrowRight' && !onTime) show(next)
    else if (event.key === 'ArrowLeft' && !onTime) show(previous)
    else return trapTab(event, dialogRef.current)
    event.preventDefault()
  }

  const changeSeconds = (value: number) => {
    setSeconds(value)
    try {
      window.localStorage.setItem(SECONDS_KEY, String(value))
    } catch {
      // It is the usual time again when the next slideshow starts.
    }
  }

  // The last one fades out, and the next one is loaded before it is needed.
  const mounted = photos.filter(({ id }) => id === current.id || id === lastId || id === next.id)
  const neighbour = (photo: Photo) =>
    several ? { id: photo.id, src: photo.thumbSrc ?? photo.previewSrc } : null

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal={!asking}
      aria-label={t('Slideshow')}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse') wake()
      }}
      className={`beside-assistant fixed inset-0 z-(--layer-popover) bg-photo-fullscreen text-on-photo outline-none ${controls ? '' : 'cursor-none'}`}
    >
      {mounted.map((photo) => {
        const shown = photo.id === current.id
        return (
          <div
            key={photo.id}
            aria-hidden={!shown}
            className={`absolute inset-0 transition-opacity duration-500 motion-reduce:transition-none ${shown ? '' : 'pointer-events-none opacity-0'}`}
          >
            <ProjectPhoto
              photo={photo}
              state={adjustments[photo.id]}
              previous={shown ? neighbour(previous) : null}
              next={shown ? neighbour(next) : null}
              onSwipe={(delta) => show(delta > 0 ? next : previous)}
              photoOnly={!controls}
              onPhotoOnlyChange={(only) => {
                if (!only) return wake()
                if (controlFocused) dialogRef.current?.focus()
                setAwake(false)
              }}
              view={shown ? view : WHOLE}
              onViewChange={setView}
              controls={false}
            />
          </div>
        )
      })}

      <div
        inert={!controls}
        onFocus={() => setControlFocused(true)}
        onBlur={() => setControlFocused(false)}
        onClick={(event) => {
          // A click or tap on Play should let the controls fade again.
          if (event.detail > 0) dialogRef.current?.focus()
        }}
        className={`safe-bottom safe-x absolute inset-x-0 bottom-0 z-10 transition-opacity focus-within:transition-none ${controls ? '' : 'pointer-events-none opacity-0'}`}
      >
        <div className="flex flex-wrap items-center justify-center gap-2 p-4">
          {several ? (
            <>
              <button
                type="button"
                onClick={() => show(previous)}
                aria-label={t('Previous photo')}
                title={t('Previous photo (←)')}
                className="icon-button icon-button--photo"
              >
                <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying((value) => !value)
                  setView(WHOLE)
                }}
                aria-label={playing ? t('Pause') : t('Play')}
                title={playing ? t('Pause (Space)') : t('Play (Space)')}
                className="icon-button icon-button--photo"
              >
                {playing ? (
                  <PauseIcon className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <PlayIcon className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => show(next)}
                aria-label={t('Next photo')}
                title={t('Next photo (→)')}
                className="icon-button icon-button--photo"
              >
                <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
              </button>
              <SegmentedChoice
                label={t('Time for each photo')}
                name="slideshow-seconds"
                options={TIMES}
                value={String(seconds)}
                onPhoto
                onChange={(value) => changeSeconds(Number(value))}
              />
            </>
          ) : null}
          <AgentButton onPhoto compact={compact || narrow} />
          <button type="button" onClick={close} className="btn btn--photo">
            {t('Close')}
          </button>
        </div>
      </div>
      {several ? (
        <p
          className={`safe-top pointer-events-none absolute inset-x-0 top-0 z-10 text-center transition-opacity ${controls ? '' : 'opacity-0'}`}
        >
          <span className="badge badge--photo mt-4 tabular-nums">
            {complete
              ? t('{value} of {count}', { value: index + 1, count })
              : t('{value} of {count} so far', { value: index + 1, count })}
          </span>
        </p>
      ) : null}
    </div>,
    document.body
  )
}
