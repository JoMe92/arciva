import { useMemo, useState } from 'react'
import { askInAgent } from '../../agent/agentStore'
import { useAi } from '../../ai/useAi'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteLook, fetchLooks, saveLook } from '../../../shared/api/looks'
import { BUILT_IN_LOOKS } from '../builtInLooks'
import { atStrength, LEAST_STRENGTH, strengthOf } from '../lookStrength'
import { LookPreview } from './LookPreview'
import { SliderControl, type SliderEvents } from './QuickFixSlider'
import {
  hasPortableLook,
  quickFixStateFromApi,
  quickFixStateToPayload,
  withFraming,
  createDefaultQuickFixState,
  type QuickFixState,
} from '../quickFixState'
import DeleteQuestion from '../../../components/DeleteQuestion'
import { MoreIcon, OverflowMenu } from '../../../components/OverflowMenu'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'
import LoadFailed from '../../../components/LoadFailed'

const LOOKS_KEY = ['looks']
const headingClasses = 'mb-2 text-xs font-medium text-[var(--text-muted,#6B645B)]'
const gridClasses = 'grid grid-cols-3 gap-2'

/** Applies whole sets of edits, and saves those of the open photo under a name. */
export function LooksTool({
  state,
  disabled,
  photo,
  onApply,
  onSlide,
  sliderEvents,
}: {
  state: QuickFixState | null
  disabled: boolean
  /** Whose small picture shows the looks. */
  photo?: { id: string; thumbSrc?: string | null } | null
  onApply: (look: QuickFixState) => void
  /** Changes the edits while the slider moves. Without it, there is no strength. */
  onSlide?: (updater: (prev: QuickFixState) => QuickFixState) => void
  sliderEvents?: SliderEvents
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)
  const {
    data: saved = [],
    isError,
    refetch,
  } = useQuery({ queryKey: LOOKS_KEY, queryFn: fetchLooks })
  const refresh = () => queryClient.invalidateQueries({ queryKey: LOOKS_KEY })
  const save = useMutation({
    mutationFn: saveLook,
    onSuccess: () => {
      setName('')
      setSaving(false)
      return refresh()
    },
  })
  const remove = useMutation({
    mutationFn: deleteLook,
    onSuccess: refresh,
    onSettled: () => setDeleting(null),
  })

  const assistant = useAi().data?.enabled

  const looks = useMemo(
    () =>
      saved.map((look) => ({
        ...look,
        state: quickFixStateFromApi(look.adjustments) ?? createDefaultQuickFixState(),
      })),
    [saved]
  )
  const strengths = [...looks, ...BUILT_IN_LOOKS].map((look) => ({
    look,
    strength: state && strengthOf(look.state, state),
  }))
  const active = strengths.find(({ strength }) => strength !== null)
  const applyButton = (look: { name: string; state: QuickFixState }) => (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active?.look.state === look.state}
      onClick={() => onApply(look.state)}
      className={`flex w-full min-w-0 flex-col overflow-hidden rounded-lg border text-left text-footnote font-semibold disabled:opacity-60 ${
        active?.look.state === look.state
          ? 'border-primary bg-[var(--sand-100,#F3EBDD)] ring-1 ring-primary'
          : 'border-border bg-surface'
      }`}
    >
      {photo?.thumbSrc ? (
        <LookPreview
          photoId={photo.id}
          src={photo.thumbSrc}
          name={look.name}
          look={look.state}
          film={state?.film ?? null}
        />
      ) : null}
      <span className="flex min-h-8 w-full items-center px-2 pointer-coarse:min-h-control">
        <span className="truncate">{look.name}</span>
      </span>
    </button>
  )

  const asked = saved.find((look) => look.id === deleting)
  const trimmed = name.trim()
  const replaces = saved.some((look) => look.name === trimmed)
  const canSave = hasPortableLook(state)
  const saveAs = (as: string) => {
    // Crop and geometry belong to this photo only.
    if (state)
      save.mutate({
        name: as,
        adjustments: quickFixStateToPayload(withFraming(state, createDefaultQuickFixState())) ?? {},
      })
  }
  const failed = save.isError
    ? t('The look could not be saved.')
    : remove.isError
      ? t('The look could not be deleted.')
      : null

  return (
    <div className="space-y-4 text-[var(--text,#1F1E1B)]">
      {saving && canSave ? (
        <form
          className="space-y-2 rounded-lg border border-border bg-surface-subtle p-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (trimmed) saveAs(trimmed)
          }}
        >
          <label className="field-label">
            {t('Name of the look')}
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              placeholder={t('Name')}
              enterKeyHint="done"
              autoComplete="off"
              className="field"
            />
          </label>
          <p className="field-hint">
            {t('Saves tones, colors and effects. Crop and repairs stay with this photo.')}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSaving(false)} className="btn btn--plain">
              {t('Cancel')}
            </button>
            <button
              type="submit"
              disabled={!trimmed || save.isPending}
              className="btn btn--secondary"
            >
              {replaces ? t('Replace') : t('Save')}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-1">
          <button
            type="button"
            disabled={disabled || !canSave}
            onClick={() => setSaving(true)}
            className="btn btn--secondary btn--compact w-full"
          >
            {t('Save my edits as a look…')}
          </button>
          {canSave ? null : (
            <p className="field-hint">
              {t('Edit the photo first. You can then use the same edits for other photos.')}
            </p>
          )}
        </div>
      )}

      {saved.length ? (
        <div role="group" aria-label={t('Your looks')}>
          <h4 className={headingClasses}>{t('Your looks')}</h4>
          <div className={gridClasses}>
            {looks.map((look) => (
              <div key={look.id} className="relative flex min-w-0">
                {applyButton(look)}
                <span
                  className={`absolute right-0 top-0 rounded-bl-lg ${photo?.thumbSrc ? 'bg-photo-control text-on-photo' : 'text-text-muted'}`}
                >
                  <OverflowMenu
                    label={t('Actions for {name}', { name: look.name })}
                    disabled={disabled}
                    trigger={{
                      content: <MoreIcon className="h-4 w-4" aria-hidden="true" />,
                      className:
                        'inline-flex h-8 w-8 items-center justify-center pointer-coarse:h-control pointer-coarse:w-control',
                    }}
                    items={[
                      ...(canSave
                        ? [
                            {
                              key: 'replace',
                              label: t('Replace with the edits of this photo'),
                              onSelect: () => saveAs(look.name),
                            },
                          ]
                        : []),
                      {
                        key: 'delete',
                        label: t('Delete {name}', { name: look.name }),
                        onSelect: () => setDeleting(look.id),
                      },
                    ]}
                  />
                </span>
              </div>
            ))}
          </div>
          {asked ? (
            <DeleteQuestion
              deleteLabel={t('Delete')}
              deleteName={t('Delete {name} for good', { name: asked.name })}
              busy={remove.isPending}
              onDelete={() => remove.mutate(asked.id)}
              onKeep={() => setDeleting(null)}
              className="mt-2"
            >
              {t('“{name}” will be deleted for good.', { name: asked.name })}
            </DeleteQuestion>
          ) : null}
        </div>
      ) : null}

      <div role="group" aria-label={t('Built-in looks')}>
        <h4 className={headingClasses}>{t('Built in')}</h4>
        <div className={gridClasses}>
          {BUILT_IN_LOOKS.map((look) => (
            <div key={look.name} className="flex min-w-0">
              {applyButton(look)}
            </div>
          ))}
        </div>
      </div>

      {/* Below the looks, so that they stay in place while the user tries one after another. */}
      {active && onSlide ? (
        <SliderControl
          label={t('Strength')}
          value={active.strength ?? 1}
          min={LEAST_STRENGTH}
          max={1}
          initial={1}
          steps={100 * (1 - LEAST_STRENGTH)}
          format={(value) => formatPercent(value)}
          disabled={disabled}
          onChange={(value) =>
            onSlide((prev) =>
              withFraming(atStrength(active.look.state, Math.round(100 * value) / 100), prev)
            )
          }
          {...sliderEvents}
        />
      ) : null}

      {assistant ? (
        <div role="group" aria-label={t('Looks by the assistant')}>
          <h4 className={headingClasses}>{t('By the assistant')}</h4>
          <div className="grid grid-cols-2 gap-2">
            {[
              [t('Match a picture'), t('Give this photo the look of the picture I attach')],
              [t('Photographer…'), `${t('Develop this photo in the style of')} `],
            ].map(([label, request]) => (
              <button
                key={label}
                type="button"
                disabled={disabled}
                onClick={() => askInAgent(request)}
                className="btn btn--ai min-w-0 px-3"
              >
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {isError ? (
        <LoadFailed onRetry={refetch}>{t('Your looks could not be loaded.')}</LoadFailed>
      ) : null}
      {failed ? (
        <p role="alert" className="message message--danger">
          {failed}
        </p>
      ) : null}
    </div>
  )
}
