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
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'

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
  const [deleting, setDeleting] = useState<string | null>(null)
  const { data: saved = [], isError } = useQuery({ queryKey: LOOKS_KEY, queryFn: fetchLooks })
  const refresh = () => queryClient.invalidateQueries({ queryKey: LOOKS_KEY })
  const save = useMutation({
    mutationFn: saveLook,
    onSuccess: () => {
      setName('')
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

  const trimmed = name.trim()
  const replaces = saved.some((look) => look.name === trimmed)
  const failed = save.isError
    ? t('The look could not be saved.')
    : remove.isError
      ? t('The look could not be deleted.')
      : isError
        ? t('Your looks could not be loaded.')
        : null

  return (
    <div className="space-y-4 text-[var(--text,#1F1E1B)]">
      {saved.length ? (
        <div role="group" aria-label={t('Your looks')}>
          <h4 className={headingClasses}>{t('Your looks')}</h4>
          <div className={gridClasses}>
            {looks.map((look) =>
              deleting === look.id ? (
                <div key={look.id} className="flex min-w-0 flex-col gap-1">
                  <button
                    type="button"
                    autoFocus
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(look.id)}
                    aria-label={t('Delete {name} for good', { name: look.name })}
                    className="h-11 min-w-0 flex-1 rounded-xl bg-[var(--danger-fill,#B42318)] px-2 text-[13px] font-semibold text-white disabled:opacity-60"
                  >
                    {t('Delete')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(null)}
                    className="h-11 rounded-xl px-2 text-[13px] font-semibold"
                  >
                    {t('Keep')}
                  </button>
                </div>
              ) : (
                <div key={look.id} className="relative flex min-w-0">
                  {applyButton(look)}
                  <button
                    type="button"
                    onClick={() => setDeleting(look.id)}
                    aria-label={t('Delete {name}', { name: look.name })}
                    title={t('Delete')}
                    className={`absolute right-0 top-0 inline-flex h-8 w-8 items-center justify-center rounded-bl-lg pointer-coarse:h-control pointer-coarse:w-control ${photo?.thumbSrc ? 'bg-photo-control text-on-photo' : 'text-text-muted'}`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M7 7l10 10M17 7 7 17" />
                    </svg>
                  </button>
                </div>
              )
            )}
          </div>
        </div>
      ) : null}

      <div role="group" aria-label={t('Built-in looks')}>
        {saved.length ? <h4 className={headingClasses}>{t('Built in')}</h4> : null}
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
                className="h-11 min-w-0 truncate rounded-xl border border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] px-3 text-left text-[13px] font-semibold text-[var(--ai,#2C5B58)] disabled:opacity-60"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {hasPortableLook(state) ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            // Crop and geometry belong to this photo only.
            const look = withFraming(state, createDefaultQuickFixState())
            if (trimmed)
              save.mutate({ name: trimmed, adjustments: quickFixStateToPayload(look) ?? {} })
          }}
        >
          <label className="block">
            <span className={`block ${headingClasses}`}>
              {t('Save the edits of this photo as a look')}
            </span>
            <span className="flex gap-2">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                placeholder={t('Name')}
                enterKeyHint="done"
                autoComplete="off"
                className="field min-w-0 flex-1"
              />
              <button
                type="submit"
                disabled={!trimmed || save.isPending}
                className="h-11 rounded-xl bg-[var(--primary,#A56A4A)] px-4 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)] disabled:opacity-50"
              >
                {replaces ? t('Replace') : t('Save')}
              </button>
            </span>
          </label>
        </form>
      ) : null}
      {failed ? (
        <p role="alert" className="text-xs text-[var(--danger,#C73A37)]">
          {failed}
        </p>
      ) : null}
    </div>
  )
}
