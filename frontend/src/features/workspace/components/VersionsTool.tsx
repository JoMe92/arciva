import { useLayoutEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteVersion, fetchVersions, saveVersion } from '../../../shared/api/editVersions'
import {
  areQuickFixStatesEqual,
  createDefaultQuickFixState,
  quickFixStateFromApi,
  quickFixStateToPayload,
  type QuickFixState,
} from '../quickFixState'
import DeleteQuestion from '../../../components/DeleteQuestion'
import { t } from '../../../shared/i18n'
import LoadFailed from '../../../components/LoadFailed'
import Loading from '../../../components/Loading'
import { focusIfLost } from '../../../shared/focus'
import { useNoConnection } from '../../../shared/hooks/useNoConnection'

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
  const nameRef = useRef<HTMLInputElement>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const deleteButtons = useRef(new Map<string, HTMLButtonElement>())
  const previousQuestion = useRef<string | null>(null)
  useLayoutEffect(() => {
    const id = previousQuestion.current
    if (id && !deleting) focusIfLost(deleteButtons.current.get(id) ?? nameRef.current)
    previousQuestion.current = deleting
  }, [deleting])

  const queryKey = ['edit-versions', projectId, photoId]
  const {
    data: versions = [],
    isPending,
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: () => fetchVersions(projectId, photoId),
  })
  const noConnection = useNoConnection()
  const refresh = () => queryClient.invalidateQueries({ queryKey })
  const save = useMutation({
    mutationFn: (version: { name: string; adjustments: Record<string, unknown> }) =>
      saveVersion(projectId, photoId, version),
    onSuccess: (_, submitted) => {
      // A slow reply must leave a new draft and its focus alone.
      setName((draft) => (draft.trim() === submitted.name ? '' : draft))
      return refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) => deleteVersion(projectId, photoId, id),
    onSuccess: refresh,
    onSettled: () => setDeleting(null),
  })

  const trimmed = name.trim()
  // Saving an existing name replaces it. Wait until we can say which action this is.
  const canSave = !disabled && trimmed && !save.isPending && !isPending && !isFetching && !isError
  const replaces = versions.some((version) => version.name === trimmed)
  const failed = save.isError
    ? t('The version could not be saved. {message}', { message: save.error.message })
    : remove.isError
      ? t('The version could not be deleted.')
      : null

  return (
    <div className="space-y-4 text-text">
      {isPending && noConnection ? (
        <p role="status" className="field-hint">
          {t('No connection. Your versions are here again as soon as it is back.')}
        </p>
      ) : null}
      {isPending && !noConnection ? <Loading>{t('Loading versions…')}</Loading> : null}
      {versions.length ? (
        <ul aria-label={t('Versions of this photo')} className="space-y-2">
          {versions.map((version) => {
            const edits = quickFixStateFromApi(version.adjustments) ?? createDefaultQuickFixState()
            const active = state !== null && areQuickFixStatesEqual(state, edits)
            return (
              <li key={version.id} className="flex gap-2">
                {deleting === version.id ? (
                  <DeleteQuestion
                    deleteLabel={t('Delete')}
                    deleteName={t('Delete {name} for good', { name: version.name })}
                    busy={remove.isPending}
                    onDelete={() => remove.mutate(version.id)}
                    onKeep={() => setDeleting(null)}
                    className="min-w-0 flex-1"
                  >
                    {t('“{name}” will be deleted for good.', { name: version.name })}
                  </DeleteQuestion>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      title={version.name}
                      onClick={() => onApply(edits)}
                      className="btn btn--secondary btn--compact min-w-0 flex-1 justify-start"
                    >
                      <span className="truncate">{version.name}</span>
                    </button>
                    <button
                      type="button"
                      ref={(button) => {
                        if (button) deleteButtons.current.set(version.id, button)
                        else deleteButtons.current.delete(version.id)
                      }}
                      disabled={remove.isPending}
                      onClick={() => setDeleting(version.id)}
                      aria-label={t('Delete {name}', { name: version.name })}
                      className="btn btn--danger-plain btn--compact"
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
          if (!canSave || !state) return
          // The disabled submit button cannot keep the keyboard.
          nameRef.current?.focus({ preventScroll: true })
          save.mutate({ name: trimmed, adjustments: quickFixStateToPayload(state) ?? {} })
        }}
      >
        <label className="field-label">
          {t('Save the edits as a version')}
          <input
            ref={nameRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            placeholder={t('Name')}
            enterKeyHint="done"
            autoComplete="off"
            className="field"
          />
        </label>
        <button type="submit" disabled={!canSave} className="btn btn--secondary mt-2 w-full">
          {replaces ? t('Replace') : t('Save')}
        </button>
        <p className="field-hint">{t('With the crop, for this photo in this project.')}</p>
      </form>
      {isError ? (
        <LoadFailed onRetry={refetch}>{t('The versions could not be loaded.')}</LoadFailed>
      ) : null}
      {failed ? (
        <p role="alert" className="field-error">
          {failed}
        </p>
      ) : null}
    </div>
  )
}
