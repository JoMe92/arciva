import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import Field from '../../../components/Field'
import ModalShell from '../../../components/modals/ModalShell'
import { saveLook, updateLook, type Look as SavedLook } from '../../../shared/api/looks'
import { t } from '../../../shared/i18n'
import { categoryOf, editsForLook, LOOK_CATEGORIES, partsOf, valuesOfParts } from '../lookSteps'
import type { QuickFixState } from '../quickFixState'

const FORM_ID = 'look-form'

export type LookTask =
  { kind: 'new' } | { kind: 'rename'; look: SavedLook } | { kind: 'update'; look: SavedLook }

/** Saves the edits of the open photo as a look, or changes one that is saved. */
export function LookDialog({
  task,
  state,
  names,
  categories,
  onDone,
  onClose,
}: {
  task: LookTask
  /** The edits of the open photo. */
  state: QuickFixState | null
  /** Of all saved looks. */
  names: string[]
  /** Groups that the user has besides the usual ones. */
  categories: string[]
  onDone: (look: SavedLook) => void
  onClose: () => void
}) {
  const old = task.kind === 'new' ? null : task.look
  const parts = task.kind === 'rename' ? [] : partsOf(state)
  const [name, setName] = useState(old?.name ?? '')
  const [category, setCategory] = useState(() =>
    // Also if only the look of the photo makes it black and white.
    old ? categoryOf(old) : state && editsForLook(state).blackWhite.enabled ? 'bw' : 'color'
  )
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(parts.map(({ key }) => key))
  )
  const save = useMutation({
    mutationFn: () => {
      const adjustments = state ? valuesOfParts(state, chosen) : {}
      if (task.kind === 'new') return saveLook({ name: name.trim(), category, adjustments })
      if (task.kind === 'update') return updateLook(task.look.id, { adjustments })
      return updateLook(task.look.id, { name: name.trim(), category })
    },
    onSuccess: (look) => {
      onDone(look)
      onClose()
    },
  })

  const trimmed = name.trim()
  const replaces = task.kind === 'new' && names.includes(trimmed)
  const taken = task.kind === 'rename' && trimmed !== old?.name && names.includes(trimmed)
  const titles = {
    new: t('Save look'),
    rename: t('Name and group'),
    update: t('Update “{name}”', { name: old?.name ?? '' }),
  }
  const labels = {
    new: replaces ? t('Replace') : t('Save'),
    rename: t('Save'),
    update: t('Update'),
  }
  const ready = trimmed && !taken && (task.kind === 'rename' || chosen.size > 0)

  return (
    <ModalShell
      title={titles[task.kind]}
      onClose={onClose}
      formId={FORM_ID}
      primaryLabel={save.isPending ? t('Saving…') : labels[task.kind]}
      primaryDisabled={!ready || save.isPending}
    >
      <form
        id={FORM_ID}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (ready && !save.isPending) save.mutate()
        }}
      >
        {task.kind === 'update' ? null : (
          <>
            <Field
              label={t('Name')}
              hint={
                replaces ? t('There is a look with this name. It will be replaced.') : undefined
              }
              error={taken ? t('There is a look with this name already.') : undefined}
            >
              {(field) => (
                <input
                  {...field}
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={60}
                  autoComplete="off"
                />
              )}
            </Field>
            <Field label={t('Group')}>
              {(field) => (
                <select
                  {...field}
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  {[
                    ...LOOK_CATEGORIES,
                    ...categories.map((value) => ({ value, label: value })),
                  ].map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </>
        )}
        {task.kind === 'rename' ? null : (
          <fieldset>
            <legend className="field-label">{t('What belongs to it')}</legend>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              {parts.map(({ key, label }) => (
                <label key={key} className="flex min-h-control items-center gap-2.5 text-body">
                  <input
                    type="checkbox"
                    checked={chosen.has(key)}
                    onChange={() =>
                      setChosen((now) => {
                        const next = new Set(now)
                        if (!next.delete(key)) next.add(key)
                        return next
                      })
                    }
                    className="accent-primary"
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="field-hint">
              {state?.look
                ? t(
                    'The edits of this photo, and the values of its look “{name}” for all tools that you did not change.',
                    { name: state.look.name }
                  )
                : t('The edits of this photo. Its crop, layers and retouching stay with it.')}
            </p>
            {task.kind === 'update' ? (
              <p className="field-hint">
                {t('Photos that have this look already stay as they are.')}
              </p>
            ) : null}
          </fieldset>
        )}
        {save.isError ? (
          <p role="alert" className="message message--danger">
            {t('The look could not be saved. {message}', { message: save.error.message })}
          </p>
        ) : null}
      </form>
    </ModalShell>
  )
}
