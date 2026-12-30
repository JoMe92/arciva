import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import DeleteQuestion from '../../../components/DeleteQuestion'
import LoadFailed from '../../../components/LoadFailed'
import { MoreIcon, OverflowMenu } from '../../../components/OverflowMenu'
import PanelBar from '../../../components/PanelBar'
import { deleteLook, fetchLooks, type Look as SavedLook } from '../../../shared/api/looks'
import { formatPercent } from '../../../shared/format'
import { useScrollEdges } from '../../../shared/hooks/useScrollEdges'
import { t } from '../../../shared/i18n'
import TrashIcon from '../../../shared/icons/TrashIcon'
import { askInAgent } from '../../agent/agentStore'
import { useAi } from '../../ai/useAi'
import { BUILT_IN_LOOKS } from '../builtInLooks'
import type { PreviewPhoto } from '../utils'
import { canMix, categoryOf, LOOK_CATEGORIES, partsOf, previewOf, type Look } from '../lookSteps'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'
import { LookDialog, type LookTask } from './LookDialog'
import { LookPreview } from './LookPreview'
import { SliderControl, type SliderEvents } from './QuickFixSlider'

const LOOKS_KEY = ['looks']
/** Kept while the application runs, so that the next photo offers the same looks. */
let lastGroup = 'all'

/** Only a tile in sight needs to work out the edits after a tap. */
function LookPicture({
  photo,
  below,
  look,
}: {
  photo: PreviewPhoto
  below: QuickFixState | null
  look: Look | null
}) {
  const isRaw = photo.type === 'RAW'
  const preview = useCallback(
    () => previewOf(below ?? createDefaultQuickFixState(), look, isRaw),
    [below, look, isRaw]
  )
  return <LookPreview photo={photo} name={look?.id ?? ''} state={preview} includeLayers />
}

/** Gives the photo a look over its own edits, and saves these as a look. */
export function LooksTool({
  state,
  saved,
  disabled,
  photo,
  onApply,
  onNotify,
  onSlide,
  onStrengthFarAway,
  sliderEvents,
}: {
  /** The edits to show, also while a slider moves. */
  state: QuickFixState | null
  /** The same without what a slider changes right now, for the small pictures. */
  saved?: QuickFixState | null
  disabled: boolean
  /** Whose small picture shows the looks. */
  photo?: PreviewPhoto | null
  /** Null takes the look away. */
  onApply: (look: Look | null) => void
  /** Says something without moving the looks. */
  onNotify?: (message: string) => void
  onSlide: (updater: (prev: QuickFixState) => QuickFixState) => void
  /** Whether the strength is only at the end of the looks. */
  onStrengthFarAway?: (farAway: boolean) => void
  sliderEvents?: SliderEvents
}) {
  const queryClient = useQueryClient()
  const [group, setGroup] = useState(lastGroup)
  const [task, setTask] = useState<LookTask | null>(null)
  const [deleting, setDeleting] = useState<SavedLook | null>(null)
  /** The tile beside one that was deleted, which gets the focus. */
  const [focused, setFocused] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const groupsRef = useScrollEdges<HTMLDivElement>()
  const { data, isError, isPending, failureCount, refetch } = useQuery({
    queryKey: LOOKS_KEY,
    queryFn: fetchLooks,
  })
  // The own looks come first, so the others would move when they arrive.
  const isWaiting = isPending && !failureCount
  const own = useMemo(() => data ?? [], [data])
  const remove = useMutation({
    mutationFn: deleteLook,
    onSuccess: (_, id) => {
      const at = shown.findIndex((look) => look.id === id)
      setFocused((shown[at + 1] ?? shown[at - 1])?.id ?? '')
      return queryClient.invalidateQueries({ queryKey: LOOKS_KEY })
    },
    onSettled: () => setDeleting(null),
  })
  const assistant = useAi().data?.enabled

  const used = state?.look ?? null
  const looks = useMemo(() => {
    const known: Look[] = [...own, ...BUILT_IN_LOOKS]
    // One that was deleted, or that somebody else gave the photo.
    if (!used || known.some(({ id }) => id === used.id)) return known
    const { id, name, adjustments } = used
    return [{ id, name: name || t('Look'), category: '', adjustments }, ...known]
  }, [own, used?.id, used?.name, used?.adjustments])
  const others = useMemo(
    () => [
      ...new Set(
        own.flatMap(({ category }) =>
          category && !LOOK_CATEGORIES.some(({ value }) => value === category) ? [category] : []
        )
      ),
    ],
    [own]
  )
  const groups = [
    { value: 'all', label: t('All', undefined, 'looks') },
    { value: 'own', label: t('Own', undefined, 'looks') },
    ...LOOK_CATEGORIES,
    ...others.map((value) => ({ value: `own:${value}`, label: value })),
  ]
  const chosen = groups.some(({ value }) => value === group) ? group : 'all'
  const ownLooks = useMemo(() => new Set<Look>(own), [own])
  const isOwn = (look: Look) => ownLooks.has(look)
  /** The photo keeps its values, but no other photo can get it. */
  const isGone = (look: Look) => Boolean(data) && !isOwn(look) && !BUILT_IN_LOOKS.includes(look)
  const shown = useMemo(() => {
    if (chosen === 'all') return looks
    if (chosen === 'own') return own
    const category = chosen.replace(/^own:/, '')
    return looks.filter((look) => categoryOf(look) === category)
  }, [chosen, looks, own])

  useEffect(() => {
    if (focused === null || deleting) return
    const tiles = rootRef.current?.querySelectorAll<HTMLElement>('[data-look]') ?? []
    ;[...tiles].find(({ dataset }) => dataset.look === focused)?.focus()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the focus was given away
    setFocused(null)
  }, [deleting, focused])

  // They show the photo with its own edits below the look, and do not follow its strength.
  const below = saved === undefined ? state : saved
  const canSave = useMemo(() => partsOf(state).length > 0, [state])

  const tile = (look: Look | null) => {
    const active = (used?.id ?? null) === (look?.id ?? null)
    const name = look?.name ?? t('None', undefined, 'look')
    const id = look?.id ?? ''
    return (
      <div key={id} className="relative min-w-0">
        <button
          type="button"
          data-look={id}
          disabled={disabled}
          aria-pressed={active}
          title={name}
          onClick={() => onApply(look)}
          className={`flex h-full w-full min-w-0 flex-col overflow-hidden rounded-tile border text-left text-footnote font-semibold disabled:opacity-60 ${
            active
              ? 'border-primary bg-surface-muted ring-1 ring-primary'
              : 'border-border bg-surface'
          }`}
        >
          {photo?.thumbSrc ? <LookPicture photo={photo} below={below} look={look} /> : null}
          <span className="flex min-h-8 w-full flex-1 flex-col justify-center px-2 py-px leading-tight pointer-coarse:min-h-control">
            <span className="line-clamp-2 break-words hyphens-auto">{name}</span>{' '}
            {look && isGone(look) ? (
              <span className="font-normal text-caption text-text-muted">
                {t('Only in this photo')}
              </span>
            ) : null}
          </span>
        </button>
        {look && isOwn(look) ? (
          <OverflowMenu
            label={t('Actions for {name}', { name })}
            trigger={{
              content: <MoreIcon className="h-4 w-4" aria-hidden="true" />,
              className: `absolute right-0 inline-flex h-8 w-8 items-center justify-center rounded-bl-tile rounded-tr-tile pointer-coarse:h-control pointer-coarse:w-control ${
                photo?.thumbSrc
                  ? 'top-0 bg-photo-control text-on-photo'
                  : 'bottom-0 text-text-muted'
              }`,
            }}
            items={[
              {
                key: 'rename',
                label: t('Change name and group…'),
                onSelect: () => setTask({ kind: 'rename', look: look as SavedLook }),
              },
              ...(canSave
                ? [
                    {
                      key: 'update',
                      label: t('Update with this photo…'),
                      hint: t('Takes over the edits of the open photo'),
                      onSelect: () => setTask({ kind: 'update', look: look as SavedLook }),
                    },
                  ]
                : []),
              {
                key: 'delete',
                danger: true,
                label: t('Delete'),
                icon: <TrashIcon className="h-5 w-5" />,
                separated: true,
                onSelect: () => setDeleting(look as SavedLook),
              },
            ]}
          />
        ) : null}
      </div>
    )
  }

  return (
    <div ref={rootRef} className="space-y-2 text-text">
      <div className="@container flex flex-wrap items-center justify-end gap-2">
        <div
          ref={groupsRef}
          role="group"
          aria-label={t('Groups of looks')}
          className="scrolls-on -my-1 flex min-w-0 flex-1 basis-32 gap-1.5 overflow-x-auto py-1"
        >
          {groups.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={chosen === value}
              onClick={(event) => {
                lastGroup = value
                setGroup(value)
                event.currentTarget.scrollIntoView?.({ inline: 'center', block: 'nearest' })
              }}
              className="chip flex-none"
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={disabled || !canSave}
          title={canSave ? undefined : t('Edit the photo first, then save its edits as a look.')}
          onClick={() => setTask({ kind: 'new' })}
          className="btn btn--secondary btn--compact flex-none"
        >
          <span className="@min-[21rem]:hidden">{t('+ Save…')}</span>
          <span className="hidden @min-[21rem]:inline">{t('+ Save look…')}</span>
        </button>
      </div>

      {deleting ? (
        <DeleteQuestion
          deleteLabel={t('Delete')}
          deleteName={t('Delete {name} for good', { name: deleting.name })}
          busy={remove.isPending}
          onDelete={() => remove.mutate(deleting.id)}
          onKeep={() => setDeleting(null)}
        >
          {t('“{name}” will be deleted for good. Photos that have it stay as they are.', {
            name: deleting.name,
          })}
        </DeleteQuestion>
      ) : null}
      {remove.isError ? (
        <p role="alert" className="message message--danger">
          {t('The look could not be deleted.')}
        </p>
      ) : null}
      {isError ? (
        <LoadFailed onRetry={refetch}>{t('Your looks could not be loaded.')}</LoadFailed>
      ) : null}

      <div role="group" aria-label={t('Looks')} className="tile-choice">
        {tile(null)}
        {isWaiting
          ? Array.from({ length: 8 }, (_, index) => (
              <span
                key={index}
                className="min-h-24 rounded-tile border border-border bg-surface-muted"
                aria-hidden="true"
              />
            ))
          : shown.map(tile)}
      </div>
      {chosen === 'own' && data && !own.length ? (
        <p className="text-footnote text-text-muted">
          {t('You have no looks of your own yet. Edit a photo, then save its edits as a look.')}
        </p>
      ) : null}

      {assistant ? (
        <OverflowMenu
          disabled={disabled}
          label={t('Look from the assistant')}
          trigger={{
            content: <span className="truncate">{t('Look from the assistant…')}</span>,
            className: 'btn btn--ai w-full',
          }}
          items={[
            {
              key: 'picture',
              label: t('Like another picture…'),
              hint: t('Attach the picture to the message'),
              onSelect: () => askInAgent(t('Give this photo the look of the picture I attach')),
            },
            {
              key: 'style',
              label: t('In the style of…'),
              hint: t('Write the name of a photographer'),
              onSelect: () => askInAgent(`${t('Develop this photo in the style of')} `),
            },
          ]}
        />
      ) : null}

      <PanelBar shown={Boolean(used && canMix(used))} onFarAway={onStrengthFarAway}>
        <SliderControl
          label={used?.name ? t('Strength: {name}', { name: used.name }) : t('Strength')}
          value={used?.strength ?? 1}
          min={0}
          max={1}
          initial={1}
          steps={100}
          format={(value) => formatPercent(value)}
          disabled={disabled || !used || !canMix(used)}
          onChange={(value) =>
            onSlide((prev) =>
              prev.look
                ? { ...prev, look: { ...prev.look, strength: Math.round(100 * value) / 100 } }
                : prev
            )
          }
          {...sliderEvents}
        />
      </PanelBar>

      {task ? (
        <LookDialog
          task={task}
          state={state}
          names={own.map(({ name }) => name)}
          categories={others}
          onClose={() => setTask(null)}
          onDone={({ name }) => {
            onNotify?.(t('“{name}” is saved.', { name }))
            void queryClient.invalidateQueries({ queryKey: LOOKS_KEY })
          }}
        />
      ) : null}
    </div>
  )
}
