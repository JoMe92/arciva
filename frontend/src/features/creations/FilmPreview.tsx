import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type {
  CreationAsset,
  CreationDocument,
  CreationFilm,
  CreationMusic,
} from '../../shared/api/creations'
import { soundUrl } from '../../shared/api/sounds'
import { trapTab } from '../../shared/trapTab'
import {
  BEHIND_A_VIDEO,
  FADE_SECONDS,
  filmLength,
  MOTION,
  photoIdsOf,
  secondsOf,
  timeLabel,
} from './document'
import PageView from './PageView'
import { usePictures } from './usePictures'
import { t } from '../../shared/i18n'
import { useLargeFiles } from '../../shared/hooks/useLargeFiles'
import { videoUrl } from './videoLength'

/** Plays the pages in the browser. The exported film looks the same. */
export default function FilmPreview({
  document: { pages, size },
  film,
  photos,
  first = 0,
  hasMusic = false,
  onClose,
}: {
  document: CreationDocument
  film: CreationFilm
  photos: CreationAsset[]
  /** The page it begins with. */
  first?: number
  /** False if the music of the film was deleted. */
  hasMusic?: boolean
  onClose: () => void
}) {
  const videos = new Set(photos.filter(({ video }) => video).map(({ id }) => id))
  // The whole film at once: a question on each page would stop it every few seconds.
  const inFilm = photoIdsOf(pages).filter((id) => videos.has(id))
  const { held, asking, load } = useLargeFiles([
    ...new Set(inFilm.map(videoUrl)),
    ...(film.music && hasMusic ? [soundUrl(film.music.sound_id)] : []),
  ])
  const dialogRef = useRef<HTMLDivElement>(null)
  /** `showing` changes also if the same page begins again. */
  const [{ shown, showing }, setPlace] = useState({ shown: first, showing: 0 })
  const [playing, setPlaying] = useState(!held)
  const page = pages[shown]
  const seconds = secondsOf(page, film)

  // Only the pages around this one, because many large pictures fill the memory of a phone.
  const near = pages.slice(Math.max(0, shown - 1), shown + 2)
  const ids = new Set(photoIdsOf(near))
  const hasVideo = (index: number) => photoIdsOf([pages[index]]).some((id) => videos.has(id))
  const pictures = usePictures(
    useSteady(
      photos.filter(({ id }) => ids.has(id)),
      [...ids].join()
    )
  )

  const show = useCallback(
    (to: number) => setPlace(({ showing }) => ({ shown: to, showing: showing + 1 })),
    []
  )
  /** Milliseconds of this page. A break must not begin it again, as its video goes on. */
  const left = useRef(0)
  useEffect(() => {
    left.current = seconds * 1000
  }, [showing, seconds])
  useEffect(() => {
    if (!playing) return
    const begun = performance.now()
    const timer = setTimeout(() => {
      left.current = 0
      if (shown + 1 < pages.length) show(shown + 1)
      else setPlaying(false)
    }, left.current)
    return () => {
      clearTimeout(timer)
      left.current -= performance.now() - begun
    }
  }, [playing, shown, showing, seconds, pages.length, show])
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => before?.focus({ preventScroll: true })
  }, [])

  const go = (to: number) => {
    if (pages[to]) show(to)
  }
  const play = () => {
    // After the end, the film begins again.
    if (!playing && shown === pages.length - 1 && left.current <= 0) show(0)
    setPlaying(!playing)
  }
  const audible = page.items.some(
    (item) => item.type === 'photo' && videos.has(item.asset_id) && (item.volume ?? 1) > 0
  )
  const over = Math.min(FADE_SECONDS, seconds / 2)
  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Preview of the film')}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
        else if (event.key === 'ArrowRight') go(shown + 1)
        else if (event.key === 'ArrowLeft') go(shown - 1)
        else trapTab(event, dialogRef.current)
      }}
      className="safe-top safe-bottom safe-x fixed inset-0 z-(--layer-popover) flex flex-col bg-black text-white outline-none"
    >
      <div
        className="flex min-h-0 flex-1 items-center justify-center"
        style={{ containerType: 'size' }}
      >
        <div
          className="relative overflow-hidden"
          style={{
            width: `min(100cqw, 100cqh * ${size.width / size.height})`,
            aspectRatio: `${size.width} / ${size.height}`,
          }}
        >
          {[shown - 1, shown].map((index) =>
            pages[index] ? (
              <div
                key={index}
                className={`absolute inset-0 ${index === shown && index > 0 && film.transition === 'fade' ? 'film-fade' : ''}`}
                style={{ animationDuration: `${over}s` }}
              >
                <div
                  className={film.motion && !hasVideo(index) ? 'film-motion' : ''}
                  style={
                    {
                      '--film-from': index % 2 ? 1 + MOTION : 1,
                      '--film-to': index % 2 ? 1 : 1 + MOTION,
                      animationDuration: `${secondsOf(pages[index], film) + FADE_SECONDS}s`,
                      animationPlayState: playing ? 'running' : 'paused',
                    } as React.CSSProperties
                  }
                >
                  <PageView
                    size={size}
                    page={pages[index]}
                    pictures={pictures}
                    videos={held ? undefined : videos}
                    playing={playing && index === shown}
                    showing={index === shown ? showing : undefined}
                  />
                </div>
              </div>
            ) : null
          )}
        </div>
      </div>
      {held ? (
        <div className="flex flex-none justify-center p-2">
          <button
            type="button"
            disabled={asking}
            onClick={() => void load().then((yes) => yes && setPlaying(true))}
            className="btn btn--photo"
          >
            {t('Load videos and music')}
          </button>
        </div>
      ) : null}
      {film.music && hasMusic && !held ? (
        <FilmMusic
          music={film.music}
          at={pages.slice(0, shown).reduce((sum, entry) => sum + secondsOf(entry, film), 0)}
          showing={showing}
          playing={playing}
          quiet={audible}
        />
      ) : null}
      <div className="flex flex-none items-center gap-2 p-3">
        <button type="button" onClick={play} className="btn btn--photo">
          {playing ? t('Pause') : t('Play')}
        </button>
        <span className="flex-1 text-xs tabular-nums">
          {t('{value} of {length} · {value2}', {
            value: shown + 1,
            length: pages.length,
            value2: timeLabel(filmLength(pages, film)),
          })}
        </span>
        <button type="button" onClick={onClose} className="btn btn--photo">
          {t('Close')}
        </button>
      </div>
    </div>,
    document.body
  )
}

/** The music behind the pages. It follows when another page is chosen. */
function FilmMusic({
  music: { sound_id, start, volume },
  at,
  showing,
  playing,
  quiet,
}: {
  music: CreationMusic
  /** When the shown page begins. */
  at: number
  /** Changes when a page begins. */
  showing: number
  playing: boolean
  /** While a video can be heard. */
  quiet: boolean
}) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.volume = volume * (quiet ? BEHIND_A_VIDEO : 1)
  }, [volume, quiet])
  useEffect(() => {
    if (!playing) ref.current?.pause()
    // Without permission for sound, the pages still show what the film looks like.
    else ref.current?.play().catch(() => {})
  }, [playing])
  const follow = useCallback(() => {
    const audio = ref.current
    if (!audio || !Number.isFinite(audio.duration)) return
    const length = audio.duration - start
    if (length <= 0) return
    const wanted = start + (at % length)
    // Small differences come from loading. Correcting them would be heard.
    if (Math.abs(audio.currentTime - wanted) > 1) audio.currentTime = wanted
  }, [at, start])
  useEffect(follow, [follow, showing])
  return (
    <audio
      ref={ref}
      src={soundUrl(sound_id)}
      // iPhones do not let a page change the volume.
      muted={volume === 0}
      preload="auto"
      onLoadedMetadata={follow}
      onEnded={({ currentTarget }) => {
        currentTarget.currentTime = start
        currentTarget.play().catch(() => {})
      }}
    />
  )
}

/** The same list until its key changes, so that nothing is rendered again. */
function useSteady<T>(list: T[], key: string): T[] {
  const [kept, setKept] = useState({ key, list })
  if (kept.key === key) return kept.list
  setKept({ key, list })
  return list
}
