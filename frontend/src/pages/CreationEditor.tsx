import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom'
import Loading from '../components/Loading'
import ModalShell from '../components/modals/ModalShell'
import { OverflowMenu } from '../components/OverflowMenu'
import { useHeaderMenu } from '../components/useHeaderMenu'
import { AgentButton } from '../features/agent/Agent'
import { useNarrowPage } from '../features/agent/agentSize'
import AddPhotosDialog from '../features/creations/AddPhotosDialog'
import {
  arrange,
  formatOf,
  itemName,
  MAX_ITEMS,
  MAX_PAGES,
  moved,
  needsItemPicker,
  newPhoto,
  newText,
  photoIdsOf,
  resizeDocument,
  spacingOf,
  type Ratios,
  type Spacing,
  USUAL_VOLUME,
} from '../features/creations/document'
import ExportCreationDialog from '../features/creations/ExportCreationDialog'
import FilmPreview from '../features/creations/FilmPreview'
import { FilmPanel, ItemPanel, PagePanel } from '../features/creations/Panel'
import Stage from '../features/creations/Stage'
import { useDraft, type SaveState } from '../features/creations/useDraft'
import PageOverview from '../features/creations/PageOverview'
import { usePictures } from '../features/creations/usePictures'
import { ProgressSlot } from '../features/hub/progressSlot'
import { pageSeconds } from '../features/creations/videoLength'
import MusicDialog, { SOUNDS_KEY } from '../features/creations/MusicDialog'
import { UndoIcon } from '../features/workspace/components/EditActions'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  ExportIcon,
  LayoutListIcon,
  PlusIcon,
} from '../features/workspace/components/icons'
import {
  createCreation,
  fetchCreation,
  type Creation,
  type CreationItem,
  type CreationPage,
} from '../shared/api/creations'
import { withBase } from '../shared/api/base'
import type { ImageHubAsset } from '../shared/api/hub'
import { fetchSounds } from '../shared/api/sounds'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import CollageIcon from '../shared/icons/CollageIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { isTyping, keyLabel } from '../shared/keyboard'
import { t } from '../shared/i18n'
import LoadFailed from '../components/LoadFailed'
import './CreationEditor.css'

const SAVE_LABELS: Record<SaveState, string> = {
  saved: t('Saved'),
  unsaved: t('Not saved'),
  saving: t('Saving…'),
  conflict: t('Not saved'),
  failed: t('Not saved'),
}

/** Opens the draft of the address. */
export default function CreationEditor() {
  const { id = '' } = useParams()
  const query = useQuery({
    queryKey: ['creation', id],
    queryFn: () => fetchCreation(id),
    // A background refresh on reconnect must not replace the open draft.
    gcTime: 0,
    staleTime: 'static',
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
          <LoadFailed onRetry={() => query.refetch()}>
            {t('Could not open the draft. {message}', { message: query.error.message })}
          </LoadFailed>
          <Link to="/creations" className="btn btn--plain">
            {t('To all drafts')}
          </Link>
        </>
      ) : (
        <Loading>{t('Loading the draft…')}</Loading>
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
  const menu = useHeaderMenu({ settingsInMenu: true, save: draft.save })
  const loggingOut = menu.pending === 'logout'
  const { document: doc, change } = draft
  const { size, pages } = doc
  const [pageShown, setPageShown] = useState(0)
  const preview = useRef<HTMLDivElement>(null)
  const settings = useRef<HTMLElement>(null)
  const [pageWidth, setPageWidth] = useState(0)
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
  const picker = needsItemPicker(page.items, size, pageWidth)
  const position = t('{value} of {length}', { value: current + 1, length: pages.length })

  // A new selection starts with its own tools, even after scrolling down the page settings.
  useEffect(() => {
    if (settings.current) settings.current.scrollTop = 0
  }, [chosen, current])

  const done = () => {
    setChosenItem(null)
    preview.current?.focus({ preventScroll: true })
    preview.current?.scrollIntoView?.({ block: 'nearest' })
  }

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
    // The answer has the edits of the new photos.
    void draft.save()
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

  const copied = useRef<{ path: string; title: string; document: Creation['document'] } | null>(
    null
  )
  const copy = useMutation({
    mutationFn: async () => {
      const { id } = await createCreation({
        kind: creation.kind,
        title: t('{title} (copy)', { title: draft.title.trim() || t('Untitled') }).slice(0, 120),
        project_id: creation.project_id,
        document: doc,
      })
      return { path: `/creations/${id}`, title: draft.title, document: doc }
    },
    onSuccess: (result) => {
      copied.current = result
      navigate(result.path, { replace: true })
    },
  })

  const { saveState, save } = draft
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (saveState === 'saved' || currentLocation.pathname === nextLocation.pathname) return false
    // A copy resolves a conflict only if it includes every change made while it was saving.
    const snapshot = copied.current
    if (saveState !== 'conflict' || snapshot?.path !== nextLocation.pathname) return true
    return snapshot.title !== draft.title || snapshot.document !== doc
  })
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (saveState === 'unsaved') void save()
    if (saveState === 'saved') blocker.proceed()
  }, [blocker, saveState, save])

  const { undo, redo } = draft
  useEffect(() => {
    if (loggingOut) return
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
  }, [undo, redo, loggingOut])

  const full = page.items.length >= MAX_ITEMS
  /** For more scenes. */
  const room = MAX_PAGES - pages.length + (page.items.length ? 0 : 1)
  const inProject = Boolean(creation.project_id && creation.project_title)
  const canExport = photoIdsOf(pages).length > 0
  const openExport = () => setExporting(true)
  const pageItems = [
    ...(compact && canExport
      ? [
          {
            key: 'export',
            label: t('Export…'),
            icon: <ExportIcon className="h-5 w-5" aria-hidden="true" />,
            onSelect: openExport,
          },
        ]
      : []),
    ...(pages.length > 1
      ? [
          {
            key: 'all-pages',
            label: t('All pages'),
            icon: <LayoutListIcon className="h-5 w-5" />,
            onSelect: () => setAllShown(true),
          },
        ]
      : []),
    {
      key: 'new-page',
      label: t('New page'),
      icon: <PlusIcon className="h-5 w-5" />,
      onSelect: () => addPage({ background: page.background, items: [] }),
      disabled: pages.length >= MAX_PAGES,
    },
    {
      key: 'copy-page',
      label: t('Duplicate page'),
      icon: <CopyIcon className="h-5 w-5" />,
      onSelect: () => addPage(page),
      disabled: pages.length >= MAX_PAGES,
    },
    ...(current > 0
      ? [
          {
            key: 'earlier',
            label: t('Move page forward'),
            icon: <ChevronLeftIcon className="h-5 w-5" />,
            onSelect: () => movePage(current - 1),
          },
        ]
      : []),
    ...(current < pages.length - 1
      ? [
          {
            key: 'later',
            label: t('Move page back'),
            icon: <ChevronRightIcon className="h-5 w-5" />,
            onSelect: () => movePage(current + 1),
          },
        ]
      : []),
    ...(pages.length > 1
      ? [
          {
            key: 'remove-page',
            danger: true,
            label: t('Remove page'),
            icon: <TrashIcon className="h-5 w-5" />,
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
      label: t('Save as a copy'),
      icon: <CopyIcon className="h-5 w-5" />,
      onSelect: () => copy.mutate(),
      disabled: copy.isPending,
    },
    // The arrow leads to the project, so the list of all drafts needs a way of its own.
    ...(inProject
      ? [
          {
            key: 'all-drafts',
            separated: true,
            label: t('All collages, books and films'),
            icon: <CollageIcon className="h-5 w-5" />,
            onSelect: () => navigate('/creations'),
          },
        ]
      : []),
  ]
  // A draft belongs to the project it was started in, as long as that exists.
  const back = inProject
    ? {
        to: `/projects/${creation.project_id}`,
        label: t('Back to “{name}”', { name: creation.project_title }),
      }
    : { to: '/creations', label: t('To all drafts') }

  const beside = !compact || short
  const icons = compact || narrow
  const problem =
    saveState === 'conflict' ? (
      t('This draft was changed on another device. Your changes here are not saved.')
    ) : saveState === 'failed' ? (
      <>
        {t('Could not save the draft.')} {draft.problem}
      </>
    ) : null
  const retry = (
    <button type="button" onClick={() => void save()} className="btn btn--secondary">
      {t('Try again')}
    </button>
  )
  return (
    <div className="draft-editor app-screen flex min-w-0 flex-col overflow-y-auto bg-surface-subtle text-text">
      <header
        inert={loggingOut}
        className="safe-top safe-x flex-shrink-0 border-b border-border bg-surface"
      >
        <h1 className="sr-only">{t('Edit {title}', { title: draft.title })}</h1>
        <div
          className={`flex min-h-14 flex-wrap items-center gap-x-1 px-2 py-1 lg:gap-x-2 lg:px-4 ${compact ? 'phone-bar' : ''}`}
        >
          <Link to={back.to} aria-label={back.label} title={back.label} className="icon-button">
            <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
          </Link>
          <input
            aria-label={t('Title')}
            value={draft.title}
            maxLength={120}
            placeholder={t('Untitled')}
            enterKeyHint="done"
            onChange={({ target }) => change({ title: target.value }, 'title')}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
            className="field min-w-0 flex-1 font-semibold lg:max-w-sm"
          />
          <span
            role="status"
            className={`field-hint mt-0 flex-none px-1 ${!beside || narrow ? 'order-last w-full text-center' : 'mr-auto w-36'}`}
          >
            {SAVE_LABELS[saveState]}
          </span>
          <ProgressSlot />
          {!compact ? (
            <button
              type="button"
              onClick={openExport}
              disabled={!canExport}
              title={canExport ? undefined : t('Add a photo first')}
              className="btn btn--primary btn--compact"
            >
              {t('Export')}
            </button>
          ) : null}
          <AgentButton compact={compact || narrow} />
          <OverflowMenu items={[...pageItems, ...menu.items]} disabled={!!menu.pending} />
        </div>
      </header>
      {menu.dialogs}
      {menu.pending ? (
        <p role="status" className={loggingOut ? 'message m-2' : 'message m-2 sm:hidden'}>
          {loggingOut ? t('Logging out…') : t('Saving…')}
        </p>
      ) : null}

      {blocker.state === 'blocked' && problem ? (
        createPortal(
          <ModalShell
            danger
            title={t('Unsaved changes')}
            onClose={blocker.reset}
            primaryLabel={t('Discard changes')}
            onPrimary={blocker.proceed}
            footerLeft={saveState === 'failed' ? retry : null}
          >
            <p role="alert">{problem}</p>
            <p className="mt-2">{t('If you leave now, you will lose your unsaved changes.')}</p>
          </ModalShell>,
          document.body
        )
      ) : saveState === 'conflict' ? (
        <div
          role="alert"
          className="message message--warning m-2 flex flex-wrap items-center gap-2"
        >
          <span className="min-w-0 grow basis-48">{problem}</span>
          <button
            type="button"
            onClick={() => copy.mutate()}
            disabled={copy.isPending}
            className="btn btn--secondary btn--compact"
          >
            {t('Save mine as a copy')}
          </button>
          <button type="button" onClick={onReload} className="btn btn--plain btn--compact">
            {t('Open the other version')}
          </button>
        </div>
      ) : saveState === 'failed' ? (
        <div role="alert" className="message message--danger m-2 flex flex-wrap items-center gap-2">
          <span className="min-w-0 grow basis-48">{problem}</span>
          {retry}
        </div>
      ) : null}
      {copy.error ? (
        <p role="alert" className="message message--danger m-2">
          {t('Could not save the copy. {message}', { message: copy.error.message })}
        </p>
      ) : null}

      <main
        inert={loggingOut}
        className={`draft-work safe-x flex min-w-0 flex-1 overflow-y-auto ${beside ? 'flex-row' : 'flex-col'}`}
      >
        <div
          ref={preview}
          role="group"
          aria-label={t('Page')}
          tabIndex={-1}
          className="draft-page flex min-h-0 min-w-0 flex-1 flex-col focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
        >
          <div className="min-h-0 flex-1">
            <Stage
              onWidth={setPageWidth}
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
          <div className="draft-actions flex flex-none flex-wrap items-center justify-between gap-1 border-t border-border bg-surface px-2 py-1">
            <div className="flex gap-1">
              <button
                type="button"
                onClick={undo}
                disabled={!undo}
                aria-label={t('Undo')}
                className={icons ? 'icon-button' : 'btn btn--plain btn--compact'}
                title={keyLabel(t('Undo (Ctrl + Z)'))}
              >
                {icons ? <UndoIcon className="h-5 w-5" /> : t('Undo')}
              </button>
              <button
                type="button"
                onClick={redo}
                disabled={!redo}
                aria-label={t('Redo')}
                className={icons ? 'icon-button' : 'btn btn--plain btn--compact'}
                title={keyLabel(t('Redo (Ctrl + Shift + Z)'))}
              >
                {icons ? <UndoIcon className="h-5 w-5 -scale-x-100" /> : t('Redo')}
              </button>
            </div>
            {pages.length > 1 ? (
              <div className="ml-auto flex min-w-0 items-center">
                <button
                  type="button"
                  aria-label={t('Previous page')}
                  title={t('Previous page')}
                  disabled={current === 0}
                  onClick={() => showPage(current - 1)}
                  className="icon-button disabled:opacity-40"
                >
                  <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`${t('All pages')}, ${position}`}
                  title={t('All pages')}
                  onClick={() => setAllShown(true)}
                  className="btn btn--plain btn--compact px-2"
                >
                  <span aria-live="polite" className="text-footnote tabular-nums">
                    {position}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={t('Next page')}
                  title={t('Next page')}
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
          ref={settings}
          aria-label={t('Settings')}
          className={`draft-settings min-w-0 flex-none space-y-4 overflow-y-auto border-border bg-surface p-4 ${
            beside ? 'w-72 max-w-[48%] border-l lg:w-80' : 'safe-bottom h-[42%] border-t'
          }`}
        >
          <h2 className="sr-only">{t('Settings')}</h2>
          {missingHere ? (
            <div className="message message--warning space-y-2">
              <p>
                {t(
                  'Some photos are no longer in the library. Restore them from the trash, or remove their places.'
                )}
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
                {t('Remove empty places')}
              </button>
            </div>
          ) : null}
          {picker ? (
            <label className="field-label">
              {t('Edit on this page')}
              <select
                className="field"
                value={chosen ?? ''}
                onChange={({ target }) => {
                  if (target.value) setChosenItem(Number(target.value))
                  else done()
                }}
              >
                <option value="">{t('Page')}</option>
                {page.items.map((item, index) => (
                  <option key={index} value={index}>
                    {index + 1}. {itemName(item, names)}
                  </option>
                ))}
              </select>
            </label>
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
              onDone={done}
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
                    {t('Play')}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  disabled={film ? !room : full}
                  title={
                    full && !film
                      ? t('A page has up to {MAX_ITEMS} photos and texts', { MAX_ITEMS })
                      : undefined
                  }
                  className="btn btn--secondary btn--compact"
                >
                  {film ? t('Add photos or videos') : t('Add photos')}
                </button>
                <button
                  type="button"
                  onClick={addText}
                  disabled={full}
                  className="btn btn--secondary btn--compact"
                >
                  {t('Add text')}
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
