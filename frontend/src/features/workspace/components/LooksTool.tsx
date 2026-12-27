import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import DeleteQuestion from '../../../components/DeleteQuestion'
import LoadFailed from '../../../components/LoadFailed'
import { MoreIcon, OverflowMenu } from '../../../components/OverflowMenu'
import { deleteLook, fetchLooks, type Look as SavedLook } from '../../../shared/api/looks'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'
import TrashIcon from '../../../shared/icons/TrashIcon'
import { askInAgent } from '../../agent/agentStore'
import { useAi } from '../../ai/useAi'
import { BUILT_IN_LOOKS } from '../builtInLooks'
import { applyLook, categoryOf, LOOK_CATEGORIES, partsOf, type Look } from '../lookSteps'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'
import { LookDialog, type LookTask } from './LookDialog'
import { LookPreview } from './LookPreview'
import { SliderControl, type SliderEvents } from './QuickFixSlider'

const LOOKS_KEY = ['looks']
/** Kept while the application runs, so that the next photo offers the same looks. */
let lastGroup = 'all'

/** Gives the photo a look over its own edits, and saves these as a look. */
export function LooksTool({
  state,
  saved,
  disabled,
  photo,
  onApply,
  onSlide,
  sliderEvents,
}: {
  /** The edits to show, also while a slider moves. */
  state: QuickFixState | null
  /** The same without what a slider changes right now, for the small pictures. */
  saved?: QuickFixState | null
  disabled: boolean
  /** Whose small picture shows the looks. */
  photo?: { id: string; type?: string; thumbSrc?: string | null } | null
  /** Null takes the look away. */
  onApply: (look: Look | null) => void
  onSlide: (updater: (prev: QuickFixState) => QuickFixState) => void
  sliderEvents?: SliderEvents
}) {
  const queryClient = useQueryClient()
  const [group, setGroup] = useState(lastGroup)
  const [task, setTask] = useState<LookTask | null>(null)
  const [deleting, setDeleting] = useState<SavedLook | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const { data, isError, refetch } = useQuery({ queryKey: LOOKS_KEY, queryFn: fetchLooks })
  const own = useMemo(() => data ?? [], [data])
  const remove = useMutation({
    mutationFn: deleteLook,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: LOOKS_KEY }),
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
  }, [own, used])
  const others = [
    ...new Set(
      own.flatMap(({ category }) =>
        category && !LOOK_CATEGORIES.some(({ value }) => value === category) ? [category] : []
      )
    ),
  ]
  const groups = [
    { value: 'all', label: t('All', undefined, 'looks') },
    { value: 'own', label: t('Own', undefined, 'looks') },
    ...LOOK_CATEGORIES,
    ...others.map((value) => ({ value: `own:${value}`, label: value })),
  ]
  const chosen = groups.some(({ value }) => value === group) ? group : 'all'
  const isOwn = (look: Look) => own.includes(look as SavedLook)
  const shown = looks.filter((look) => {
    if (chosen === 'all') return true
    if (chosen === 'own') return isOwn(look)
    return categoryOf(look) === chosen.replace(/^own:/, '')
  })

  // They show the photo with its own edits below the look, and do not follow its strength.
  const below = (saved === undefined ? state : saved) ?? createDefaultQuickFixState()
  // As text, so that a new strength or an equal state does not render all of them again.
  const ownEdits = JSON.stringify({ ...below, look: null })
  const tiles = useMemo(() => {
    const photoState = JSON.parse(ownEdits) as QuickFixState
    const all: (Look | null)[] = [null, ...looks]
    return new Map(all.map((look) => [look?.id ?? '', applyLook(photoState, look, false)]))
  }, [ownEdits, looks])

  const tile = (look: Look | null) => {
    const active = (used?.id ?? null) === (look?.id ?? null)
    const name = look?.name ?? t('None', undefined, 'look')
    const id = look?.id ?? ''
    return (
      <div key={id} className="relative min-w-0">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={active}
          title={name}
          onClick={() => {
            setSaid(null)
            onApply(look)
          }}
          className={`flex w-full min-w-0 flex-col overflow-hidden rounded-tile border text-left text-footnote font-semibold disabled:opacity-60 ${
            active
              ? 'border-primary bg-surface-muted ring-1 ring-primary'
              : 'border-border bg-surface'
          }`}
        >
          {photo?.thumbSrc ? (
            <LookPreview
              photoId={photo.id}
              src={photo.thumbSrc}
              name={id}
              state={tiles.get(id) ?? createDefaultQuickFixState()}
            />
          ) : null}
          <span className="flex min-h-8 w-full items-center px-2 pointer-coarse:min-h-control">
            <span className="truncate">{name}</span>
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
              ...(partsOf(state).length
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

  const canSave = partsOf(state).length > 0
  return (
    <div className="space-y-3 text-text">
      <div role="group" aria-label={t('Groups of looks')} className="flex flex-wrap gap-1.5">
        {groups.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={chosen === value}
            onClick={() => {
              lastGroup = value
              setGroup(value)
            }}
            className="chip"
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled || !canSave}
          title={canSave ? undefined : t('Edit the photo first, then save its edits as a look.')}
          onClick={() => {
            setSaid(null)
            setTask({ kind: 'new' })
          }}
          className="btn btn--secondary btn--compact ml-auto"
        >
          {t('+ Save…')}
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
      {said ? (
        <p role="status" className="message">
          {said}
        </p>
      ) : null}
      {remove.isError ? (
        <p role="alert" className="message message--danger">
          {t('The look could not be deleted.')}
        </p>
      ) : null}
      {isError ? (
        <LoadFailed onRetry={refetch}>{t('Your looks could not be loaded.')}</LoadFailed>
      ) : null}

      <div role="group" aria-label={t('Looks')} className="grid grid-cols-3 gap-2">
        {tile(null)}
        {shown.map(tile)}
      </div>
      {chosen === 'own' && data && !own.length ? (
        <p className="text-footnote text-text-muted">
          {t('You have no looks of your own yet. Edit a photo, then save its edits as a look.')}
        </p>
      ) : null}

      {/* Stays in sight below a long list, and in its place without a look. It covers the
          padding of the panel on a phone, where pictures would show below it. */}
      <div className="sticky -bottom-3 z-10 -mx-1 bg-surface px-1 pb-4 pt-2">
        <SliderControl
          label={t('Strength')}
          value={used?.strength ?? 1}
          min={0}
          max={1}
          initial={1}
          steps={100}
          format={(value) => formatPercent(value)}
          disabled={disabled || !used}
          onChange={(value) =>
            onSlide((prev) =>
              prev.look
                ? { ...prev, look: { ...prev.look, strength: Math.round(100 * value) / 100 } }
                : prev
            )
          }
          {...sliderEvents}
        />
      </div>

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

      {task ? (
        <LookDialog
          task={task}
          state={state}
          names={own.map(({ name }) => name)}
          categories={others}
          onClose={() => setTask(null)}
          onDone={({ name }) => {
            setSaid(t('“{name}” is saved.', { name }))
            void queryClient.invalidateQueries({ queryKey: LOOKS_KEY })
          }}
        />
      ) : null}
    </div>
  )
}
