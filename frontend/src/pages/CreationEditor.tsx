import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { OverflowMenu } from '../components/OverflowMenu'
import { AgentButton } from '../features/agent/Agent'
import { useNarrowPage } from '../features/agent/agentSize'
import AddPhotosDialog from '../features/creations/AddPhotosDialog'
import {
  arrange,
  formatOf,
  MAX_ITEMS,
  MAX_PAGES,
  moved,
  newPhoto,
  newText,
  photoIdsOf,
  resizeDocument,
  spacingOf,
  type Ratios,
  type Spacing,
} from '../features/creations/document'
import ExportCreationDialog from '../features/creations/ExportCreationDialog'
import FilmPreview from '../features/creations/FilmPreview'
import { FilmPanel, ItemPanel, PagePanel } from '../features/creations/Panel'
import Stage from '../features/creations/Stage'
import { openDraft, useDraft, type SaveState } from '../features/creations/useDraft'
import PageOverview from '../features/creations/PageOverview'
import { usePictures } from '../features/creations/usePictures'
import { pageSeconds } from '../features/creations/videoLength'
import MusicDialog, { SOUNDS_KEY } from '../features/creations/MusicDialog'
import { ChevronLeftIcon, ChevronRightIcon } from '../features/workspace/components/icons'
import {
  createCreation,
  type Creation,
  type CreationItem,
  type CreationPage,
} from '../shared/api/creations'
import { withBase } from '../shared/api/base'
import type { ImageHubAsset } from '../shared/api/hub'
import { fetchSounds } from '../shared/api/sounds'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { isTyping } from '../shared/keyboard'

/** Leaves room for the sound of the videos. */
const USUAL_VOLUME = 0.8

const SAVE_LABELS: Record<SaveState, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  conflict: 'Not saved',
  failed: 'Not saved',
}

/** Opens the draft of the address. */
export default function CreationEditor() {
  const { id = '' } = useParams()
  const query = useQuery({
    queryKey: ['creation', id],
    queryFn: () => openDraft(id),
    // The editor keeps the content from here on. A draft opened again is read again.
    gcTime: 0,
    staleTime: Infinity,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  })
  if (query.data)
    return (
      <Editor
        key={`${id} ${query.dataUpdatedAt}`}
        creation={query.data}
        onReload={() => void query.refetch()}
      />
    )
  return (
    <div className="app-screen flex flex-col items-center justify-center gap-3 bg-surface-subtle p-6 text-center text-sm text-text">
      {query.error ? (
        <>
          <p role="alert">Could not open the draft. {query.error.message}</p>
          <button type="button" onClick={() => query.refetch()} className="btn btn--secondary">
            Try again
          </button>
          <Link to="/creations" className="btn btn--plain">
            To all drafts
          </Link>
        </>
      ) : (
        <p role="status">Opening the draft…</p>
      )}
    </div>
  )
}

function Editor({ creation, onReload }: { creation: Creation; onReload: () => void }) {
  const { compact, short } = useCompactLayout()
  const narrow = useNarrowPage()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const draft = useDraft(creation)
  const { document: doc, change } = draft
  const { size, pages } = doc
  const [pageShown, setPageShown] = useState(0)
  const [chosenItem, setChosenItem] = useState<number | null>(null)
  const [spacing, setSpacing] = useState<Spacing>(() => spacingOf(pages[0], size))
  const [safeShown, setSafeShown] = useState(false)
  const [adding, setAdding] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [allShown, setAllShown] = useState(false)
  const [choosingMusic, setChoosingMusic] = useState(false)
  const film = doc.film ?? null
  const sounds = useQuery({ queryKey: SOUNDS_KEY, queryFn: fetchSounds, enabled: !!film?.music })
  /** Undefined until it is known, and null if it was deleted. */
  const music = sounds.data && (sounds.data.find(({ id }) => id === film?.music?.sound_id) ?? null)

  // Undo can take pages and items away.
  const current = Math.min(pageShown, pages.length - 1)
  const page = pages[current]
  const chosen = chosenItem !== null && chosenItem < page.items.length ? chosenItem : null
  const covered = formatOf(size)?.covered

  const photosHere = useMemo(() => {
    const ids = new Set(photoIdsOf([page]))
    return draft.photos.filter(({ id }) => ids.has(id))
  }, [page, draft.photos])
  const idsHere = photosHere.map(({ id }) => id).join()
  // Moving an item must not start the pictures afresh.
  const steadyPhotos = useMemo(() => photosHere, [idsHere, draft.photos])
  const pictures = usePictures(steadyPhotos)
  const ratios: Ratios = Object.fromEntries(
    draft.photos.map(({ id, width, height }) => [id, width && height ? width / height : undefined])
  )
  const names = Object.fromEntries(draft.photos.map(({ id, name }) => [id, name]))
  const isVideo = (item: CreationItem) =>
    item.type === 'photo' && !!draft.photos.find(({ id }) => id === item.asset_id)?.video
  const missingHere = page.items.some(
    (item) => item.type === 'photo' && draft.missing.includes(item.asset_id)
  )

  // The list shows the drafts as they are now.
  useEffect(
    () => () => void queryClient.invalidateQueries({ queryKey: ['creations'] }),
    [queryClient]
  )

  const setPages = (next: CreationPage[], step?: string) =>
    change({ document: { ...doc, pages: next } }, step)
  const setPage = (next: Partial<CreationPage>, step?: string) =>
    setPages(
      pages.map((entry, index) => (index === current ? { ...entry, ...next } : entry)),
      step && `${current} ${step}`
    )
  const setItem = (index: number, item: CreationItem, step?: string) =>
    setPage(
      { items: page.items.map((entry, other) => (other === index ? item : entry)) },
      step && `${index} ${step}`
    )
  const removeItem = (index: number) => {
    setPage({ items: page.items.filter((_, other) => other !== index) })
    setChosenItem(null)
  }
  const showPage = (index: number) => {
    setPageShown(index)
    setChosenItem(null)
  }
  const arrangePage = (next: Spacing, step?: string) => {
    setSpacing(next)
    setPage(arrange(page, size, ratios, next), step)
  }

  const addPhotos = async (photos: ImageHubAsset[]) => {
    // The dialog stays open meanwhile, so that nothing else can be changed.
    const seconds = await pageSeconds(
      photos.filter(({ type }) => type === 'VIDEO').map(({ asset_id }) => asset_id)
    )
    draft.addPhotos(
      photos.map((photo) => ({
        id: photo.asset_id,
        name: photo.original_filename,
        raw: photo.type === 'RAW',
        video: photo.type === 'VIDEO',
        width: photo.width ?? null,
        height: photo.height ?? null,
        thumb_url: withBase(photo.thumb_url),
        medium_url: withBase(photo.medium_url),
        grid_url: withBase(photo.grid_url),
        preview_url: withBase(photo.preview_url),
        edits: null,
      }))
    )
    const place = { x: 0, y: 0, width: size.width, height: size.height }
    const added = photos.map(({ asset_id }) => newPhoto(asset_id, place, !film))
    const items = [...page.items, ...added]
    const known = {
      ...ratios,
      ...Object.fromEntries(
        photos.map(({ asset_id, width, height }) => [
          asset_id,
          width && height ? width / height : undefined,
        ])
      ),
    }
    if (film) {
      // Every photo is a scene of its own. An empty page takes the first one.
      const begun = page.items.length ? current + 1 : current
      const scenes = added.map((item) => ({
        background: page.background,
        items: [item],
        seconds: seconds[item.asset_id] ?? null,
      }))
      setPages([...pages.slice(0, begun), ...scenes, ...pages.slice(current + 1)])
      showPage(begun)
    } else {
      setPage(arrange({ ...page, items }, size, known, spacing))
    }
    setAdding(false)
    // The answer has the edits of the new photos. The change is there after this moment.
    window.setTimeout(() => void draft.save())
  }
  const addText = () => {
    setPage({ items: [...page.items, newText(size, page.background)] })
    setChosenItem(page.items.length)
  }

  const addPage = (next: CreationPage) => {
    setPages([...pages.slice(0, current + 1), next, ...pages.slice(current + 1)])
    showPage(current + 1)
  }
  const movePage = (to: number, from = current) => {
    setPages(moved(pages, from, to))
    showPage(to)
  }

  const copy = useMutation({
    mutationFn: () =>
      createCreation({
        kind: creation.kind,
        title: `${draft.title.trim() || 'Untitled'} (copy)`.slice(0, 120),
        project_id: creation.project_id,
        document: doc,
      }),
    onSuccess: ({ id }) => navigate(`/creations/${id}`, { replace: true }),
  })

  const { undo, redo } = draft
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return
      if (document.querySelector('[role="dialog"], [role="menu"]')) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      event.preventDefault()
      if (key === 'y' || event.shiftKey) redo?.()
      else undo?.()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [undo, redo])

  const full = page.items.length >= MAX_ITEMS
  /** For more scenes. */
  const room = MAX_PAGES - pages.length + (page.items.length ? 0 : 1)
  const pageItems = [
    ...(pages.length > 1
      ? [{ key: 'all', label: 'All pages', onSelect: () => setAllShown(true) }]
      : []),
    {
      key: 'new-page',
      label: 'New page',
      onSelect: () => addPage({ background: page.background, items: [] }),
      disabled: pages.length >= MAX_PAGES,
    },
    {
      key: 'copy-page',
      label: 'Duplicate page',
      onSelect: () => addPage(page),
      disabled: pages.length >= MAX_PAGES,
    },
    ...(current > 0
      ? [{ key: 'earlier', label: 'Move page forward', onSelect: () => movePage(current - 1) }]
      : []),
    ...(current < pages.length - 1
      ? [{ key: 'later', label: 'Move page back', onSelect: () => movePage(current + 1) }]
      : []),
    ...(pages.length > 1
      ? [
          {
            key: 'remove-page',
            label: 'Remove page',
            onSelect: () => {
              setPages(pages.filter((_, index) => index !== current))
              showPage(Math.max(0, current - 1))
            },
          },
        ]
      : []),
    {
      key: 'copy',
      separated: true,
      label: 'Save as a copy',
      onSelect: () => copy.mutate(),
      disabled: copy.isPending,
    },
  ]

  const beside = !compact || short
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <header className="safe-top safe-x flex-shrink-0 border-b border-border bg-surface">
        <h1 className="sr-only">Edit {draft.title}</h1>
        <div className="flex h-14 items-center gap-1 px-2 lg:gap-2 lg:px-4">
          <Link
            to="/creations"
            aria-label="To all drafts"
            title="To all drafts"
            className="icon-button"
          >
            <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
          </Link>
          <input
            aria-label="Title"
            value={draft.title}
            maxLength={120}
            placeholder="Untitled"
            enterKeyHint="done"
            onChange={({ target }) => change({ title: target.value }, 'title')}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
            className="field min-w-0 flex-1 font-semibold lg:max-w-sm"
          />
          <span role="status" className="field-hint hidden flex-none px-1 sm:block lg:mr-auto">
            {SAVE_LABELS[draft.saveState]}
          </span>
          <AgentButton compact={compact || narrow} />
          <button
            type="button"
            onClick={() => setExporting(true)}
            disabled={!photoIdsOf(pages).length}
            title={photoIdsOf(pages).length ? undefined : 'Add a photo first'}
            className="btn btn--primary btn--compact"
          >
            Export
          </button>
          <OverflowMenu items={pageItems} />
        </div>
      </header>

      {draft.saveState === 'conflict' ? (
        <div
          role="alert"
          className="message message--warning m-2 flex flex-wrap items-center gap-2"
        >
          <span className="min-w-48 flex-1">
            This draft was changed on another device. Your changes here are not saved.
          </span>
          <button
            type="button"
            onClick={() => copy.mutate()}
            disabled={copy.isPending}
            className="btn btn--secondary btn--compact"
          >
            Save mine as a copy
          </button>
          <button type="button" onClick={onReload} className="btn btn--plain btn--compact">
            Open the other version
          </button>
        </div>
      ) : draft.saveState === 'failed' ? (
        <div role="alert" className="message message--danger m-2 flex flex-wrap items-center gap-2">
          <span className="min-w-48 flex-1">Could not save the draft. {draft.problem}</span>
          <button
            type="button"
            onClick={() => void draft.save()}
            className="btn btn--secondary btn--compact"
          >
            Try again
          </button>
        </div>
      ) : null}
      {copy.error ? (
        <p role="alert" className="message message--danger m-2">
          Could not save the copy. {copy.error.message}
        </p>
      ) : null}

      <main className={`safe-x flex min-h-0 flex-1 ${beside ? 'flex-row' : 'flex-col'}`}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <Stage
              size={size}
              page={page}
              pictures={pictures}
              missing={draft.missing}
              names={names}
              chosen={chosen}
              covered={safeShown ? covered : undefined}
              onChoose={setChosenItem}
              onChange={setItem}
              onRemove={removeItem}
            />
          </div>
          <div className="flex flex-none items-center justify-between gap-1 border-t border-border bg-surface px-2 py-1">
            <div className="flex">
              <button
                type="button"
                onClick={undo}
                disabled={!undo}
                className="btn btn--plain btn--compact"
                title="Undo (Ctrl + Z)"
              >
                Undo
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!redo}
                className="btn btn--plain btn--compact"
                title="Redo (Ctrl + Shift + Z)"
              >
                Redo
              </button>
            </div>
            {pages.length > 1 ? (
              <div className="flex items-center">
                <button
                  type="button"
                  aria-label="Previous page"
                  title="Previous page"
                  disabled={current === 0}
                  onClick={() => showPage(current - 1)}
                  className="icon-button disabled:opacity-40"
                >
                  <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="All pages"
                  onClick={() => setAllShown(true)}
                  className="btn btn--plain btn--compact px-2"
                >
                  <span aria-live="polite" className="text-footnote tabular-nums">
                    {current + 1} of {pages.length}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Next page"
                  title="Next page"
                  disabled={current === pages.length - 1}
                  onClick={() => showPage(current + 1)}
                  className="icon-button disabled:opacity-40"
                >
                  <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>
        </div>

        <aside
          aria-label="Settings"
          className={`flex-none space-y-4 overflow-y-auto border-border bg-surface p-4 ${
            beside ? 'w-72 border-l lg:w-80' : 'safe-bottom h-[38dvh] border-t'
          }`}
        >
          {missingHere ? (
            <div className="message message--warning space-y-2">
              <p>
                Some photos are no longer in the library. Restore them from the trash, or remove
                their places.
              </p>
              <button
                type="button"
                onClick={() => {
                  setPage({
                    items: page.items.filter(
                      (item) => item.type !== 'photo' || !draft.missing.includes(item.asset_id)
                    ),
                  })
                  setChosenItem(null)
                }}
                className="btn btn--secondary btn--compact"
              >
                Remove empty places
              </button>
            </div>
          ) : null}
          {chosen !== null ? (
            <ItemPanel
              key={`${current} ${chosen}`}
              item={page.items[chosen]}
              video={isVideo(page.items[chosen])}
              size={size}
              place={chosen}
              count={page.items.length}
              onChange={(item, step) => setItem(chosen, item, step)}
              onMove={(to) => {
                setPage({ items: moved(page.items, chosen, to) })
                setChosenItem(to)
              }}
              onRemove={() => removeItem(chosen)}
              onDone={() => setChosenItem(null)}
            />
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {film ? (
                  <button
                    type="button"
                    onClick={() => setPlaying(true)}
                    className="btn btn--secondary btn--compact"
                  >
                    Play
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  disabled={film ? !room : full}
                  title={
                    full && !film ? `A page has up to ${MAX_ITEMS} photos and texts` : undefined
                  }
                  className="btn btn--secondary btn--compact"
                >
                  {film ? 'Add photos or videos' : 'Add photos'}
                </button>
                <button
                  type="button"
                  onClick={addText}
                  disabled={full}
                  className="btn btn--secondary btn--compact"
                >
                  Add text
                </button>
              </div>
              {film ? (
                <FilmPanel
                  film={film}
                  music={music}
                  onChooseMusic={() => setChoosingMusic(true)}
                  pages={pages}
                  current={current}
                  onFilm={(next, step) => change({ document: { ...doc, film: next } }, step)}
                  onSeconds={(seconds, step) => setPage({ seconds }, step)}
                />
              ) : null}
              <PagePanel
                key={current}
                size={size}
                page={page}
                spacing={spacing}
                safeShown={covered ? safeShown : undefined}
                onSize={(next, step) => change({ document: resizeDocument(doc, next) }, step)}
                onBackground={(background, step) => setPage({ background }, step)}
                onArrange={arrangePage}
                onSafeShown={setSafeShown}
              />
            </>
          )}
        </aside>
      </main>

      {adding ? (
        <AddPhotosDialog
          most={film ? room : MAX_ITEMS - page.items.length}
          videos={film !== null}
          onAdd={addPhotos}
          onClose={() => setAdding(false)}
        />
      ) : null}
      {choosingMusic && film ? (
        <MusicDialog
          chosenId={music?.id ?? null}
          onChoose={(next) => {
            const volume = film.music?.volume ?? USUAL_VOLUME
            const start = film.music?.sound_id === next.id ? film.music.start : 0
            change({
              document: { ...doc, film: { ...film, music: { sound_id: next.id, start, volume } } },
            })
            setChoosingMusic(false)
          }}
          onClose={() => setChoosingMusic(false)}
        />
      ) : null}
      {allShown ? (
        <PageOverview
          pages={pages}
          size={size}
          photos={draft.photos}
          missing={draft.missing}
          current={current}
          book={creation.kind === 'book'}
          onOpen={(index) => {
            showPage(index)
            setAllShown(false)
          }}
          onMove={(from, to) => movePage(to, from)}
          onClose={() => setAllShown(false)}
        />
      ) : null}
      {playing && film ? (
        <FilmPreview
          document={doc}
          film={film}
          photos={draft.photos}
          first={current}
          hasMusic={!!music}
          onClose={() => setPlaying(false)}
        />
      ) : null}
      {exporting ? (
        <ExportCreationDialog
          id={creation.id}
          unit={size.unit}
          pages={pages.length}
          film={film !== null}
          save={draft.save}
          onClose={() => setExporting(false)}
        />
      ) : null}
    </div>
  )
}
