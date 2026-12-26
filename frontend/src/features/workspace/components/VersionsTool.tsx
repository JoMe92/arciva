import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteVersion, fetchVersions, saveVersion } from '../../../shared/api/editVersions'
import {
  areQuickFixStatesEqual,
  createDefaultQuickFixState,
  quickFixStateFromApi,
  quickFixStateToPayload,
  type QuickFixState,
} from '../quickFixState'
import { t } from '../../../shared/i18n'

export type VersionsOf = {
  projectId: string
  photoId: string
  onApply: (state: QuickFixState) => void
}

/** Keeps the edits of the open photo under names, and brings them back. */
export function VersionsTool({
  projectId,
  photoId,
  onApply,
  state,
  disabled,
}: VersionsOf & { state: QuickFixState | null; disabled: boolean }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const queryKey = ['edit-versions', projectId, photoId]
  const { data: versions = [], isError } = useQuery({
    queryKey,
    queryFn: () => fetchVersions(projectId, photoId),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey })
  const save = useMutation({
    mutationFn: (version: { name: string; adjustments: Record<string, unknown> }) =>
      saveVersion(projectId, photoId, version),
    onSuccess: () => {
      setName('')
      return refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) => deleteVersion(projectId, photoId, id),
    onSuccess: refresh,
    onSettled: () => setDeleting(null),
  })

  const trimmed = name.trim()
  const replaces = versions.some((version) => version.name === trimmed)
  const failed = save.isError
    ? t('The version could not be saved. {message}', { message: save.error.message })
    : remove.isError
      ? t('The version could not be deleted.')
      : isError
        ? t('The versions could not be loaded.')
        : null

  return (
    <div className="space-y-4 text-[var(--text,#1F1E1B)]">
      {versions.length ? (
        <ul aria-label={t('Versions of this photo')} className="space-y-2">
          {versions.map((version) => {
            const edits = quickFixStateFromApi(version.adjustments) ?? createDefaultQuickFixState()
            const active = state !== null && areQuickFixStatesEqual(state, edits)
            return (
              <li key={version.id} className="flex gap-2">
                {deleting === version.id ? (
                  <>
                    <button
                      type="button"
                      autoFocus
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(version.id)}
                      aria-label={t('Delete {name} for good', { name: version.name })}
                      className="btn btn--danger min-w-0 flex-1"
                    >
                      {t('Delete')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(null)}
                      className="btn btn--plain"
                    >
                      {t('Keep')}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => onApply(edits)}
                      className="chip min-w-0 flex-1 justify-start"
                    >
                      <span className="truncate">{version.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(version.id)}
                      aria-label={t('Delete {name}', { name: version.name })}
                      className="btn btn--plain"
                    >
                      {t('Delete')}
                    </button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!trimmed || !state) return
          save.mutate({ name: trimmed, adjustments: quickFixStateToPayload(state) ?? {} })
        }}
      >
        <label className="field-label">
          {t('Save the edits as a version')}
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            placeholder={t('Name')}
            enterKeyHint="done"
            autoComplete="off"
            className="field"
          />
        </label>
        <button
          type="submit"
          disabled={disabled || !trimmed || save.isPending}
          className="btn btn--primary mt-2 w-full"
        >
          {replaces ? t('Replace') : t('Save')}
        </button>
        <p className="field-hint">{t('With the crop, for this photo in this project.')}</p>
      </form>
      {failed ? (
        <p role="alert" className="field-error">
          {failed}
        </p>
      ) : null}
    </div>
  )
}
