import { useState } from 'react'
import { askInAgent } from '../../agent/agentStore'
import { useAi } from '../../ai/useAi'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteLook, fetchLooks, saveLook } from '../../../shared/api/looks'
import { BUILT_IN_LOOKS } from '../builtInLooks'
import {
  areQuickFixStatesEqual,
  hasPortableLook,
  quickFixStateFromApi,
  quickFixStateToPayload,
  withFraming,
  createDefaultQuickFixState,
  type QuickFixState,
} from '../quickFixState'

const LOOKS_KEY = ['looks']
const headingClasses = 'mb-2 text-xs font-medium text-[var(--text-muted,#6B645B)]'
const gridClasses = 'grid grid-cols-2 gap-2'

/** Applies whole sets of edits, and saves those of the open photo under a name. */
export function LooksTool({
  state,
  disabled,
  onApply,
}: {
  state: QuickFixState | null
  disabled: boolean
  onApply: (look: QuickFixState) => void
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

  const isActive = (look: QuickFixState) =>
    state !== null && areQuickFixStatesEqual(state, withFraming(look, state))
  const applyButton = (label: string, look: QuickFixState, className = '') => (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={isActive(look)}
      onClick={() => onApply(look)}
      className={`h-11 min-w-0 truncate rounded-xl border px-3 text-left text-[13px] font-semibold disabled:opacity-60 ${
        isActive(look)
          ? 'border-[var(--primary,#A56A4A)] bg-[var(--sand-100,#F3EBDD)]'
          : 'border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)]'
      } ${className}`}
    >
      {label}
    </button>
  )

  const trimmed = name.trim()
  const replaces = saved.some((look) => look.name === trimmed)
  const failed = save.isError
    ? 'The look could not be saved.'
    : remove.isError
      ? 'The look could not be deleted.'
      : isError
        ? 'Your looks could not be loaded.'
        : null

  return (
    <div className="space-y-4 text-[var(--text,#1F1E1B)]">
      {saved.length ? (
        <div role="group" aria-label="Your looks">
          <h4 className={headingClasses}>Your looks</h4>
          <div className={gridClasses}>
            {saved.map((look) =>
              deleting === look.id ? (
                <div key={look.id} className="flex min-w-0 gap-1">
                  <button
                    type="button"
                    autoFocus
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(look.id)}
                    aria-label={`Delete ${look.name} for good`}
                    className="h-11 min-w-0 flex-1 rounded-xl bg-[var(--danger-fill,#B42318)] px-2 text-[13px] font-semibold text-white disabled:opacity-60"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(null)}
                    className="h-11 rounded-xl px-2 text-[13px] font-semibold"
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <div key={look.id} className="relative flex min-w-0">
                  {applyButton(
                    look.name,
                    quickFixStateFromApi(look.adjustments) ?? createDefaultQuickFixState(),
                    'flex-1 pr-11'
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleting(look.id)}
                    aria-label={`Delete ${look.name}`}
                    title="Delete"
                    className="absolute right-0 top-0 inline-flex h-11 w-11 items-center justify-center text-[var(--text-muted,#6B645B)]"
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

      <div role="group" aria-label="Built-in looks">
        {saved.length ? <h4 className={headingClasses}>Built in</h4> : null}
        <div className={gridClasses}>
          {BUILT_IN_LOOKS.map((look) => (
            <div key={look.name} className="flex min-w-0">
              {applyButton(look.name, look.state, 'flex-1')}
            </div>
          ))}
        </div>
      </div>

      {assistant ? (
        <div role="group" aria-label="Looks by the assistant">
          <h4 className={headingClasses}>By the assistant</h4>
          <div className={gridClasses}>
            {[
              ['Match a picture', 'Give this photo the look of the picture I attach'],
              ['Photographer…', 'Develop this photo in the style of '],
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
              Save the edits of this photo as a look
            </span>
            <span className="flex gap-2">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                placeholder="Name"
                enterKeyHint="done"
                autoComplete="off"
                className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--border,#EDE1C6)] bg-[var(--surface,#FFFFFF)] px-3 text-base lg:text-[13px]"
              />
              <button
                type="submit"
                disabled={!trimmed || save.isPending}
                className="h-11 rounded-xl bg-[var(--primary,#A56A4A)] px-4 text-[13px] font-semibold text-[var(--primary-contrast,#FFFFFF)] disabled:opacity-50"
              >
                {replaces ? 'Replace' : 'Save'}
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
