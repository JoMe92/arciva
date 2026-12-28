import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import Field from '../../../components/Field'
import ModalShell from '../../../components/modals/ModalShell'
import { saveLook, updateLook, type Look as SavedLook } from '../../../shared/api/looks'
import { t } from '../../../shared/i18n'
import { isBuiltInName } from '../builtInLooks'
import {
  categoryOf,
  isBlackAndWhite,
  LOOK_CATEGORIES,
  mixesDetails,
  partsOf,
  valuesOfParts,
} from '../lookSteps'
import type { QuickFixState } from '../quickFixState'

const FORM_ID = 'look-form'
/** No name of a group, because those have no spaces at their ends. */
const NEW_GROUP = ' new '

export type LookTask =
  { kind: 'new' } | { kind: 'rename'; look: SavedLook } | { kind: 'update'; look: SavedLook }

/** Whoever types the name of a usual group means that one. */
const groupNamed = (name: string) =>
  LOOK_CATEGORIES.find(({ label }) => label.toLowerCase() === name.trim().toLowerCase())?.value ??
  name.trim()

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
    old ? categoryOf(old) : state && isBlackAndWhite(state) ? 'bw' : 'color'
  )
  const [newGroup, setNewGroup] = useState('')
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(parts.map(({ key }) => key))
  )
  const save = useMutation({
    mutationFn: () => {
      const values = state ? valuesOfParts(state, chosen) : { adjustments: {} }
      const group = category === NEW_GROUP ? groupNamed(newGroup) : category
      if (task.kind === 'new') return saveLook({ name: name.trim(), category: group, ...values })
      if (task.kind === 'update') return updateLook(task.look.id, values)
      return updateLook(task.look.id, { name: name.trim(), category: group })
    },
    onSuccess: (look) => {
      onDone(look)
      onClose()
    },
  })

  const trimmed = name.trim()
  const replaces = task.kind === 'new' && names.includes(trimmed)
  const taken = task.kind === 'rename' && trimmed !== old?.name && names.includes(trimmed)
  const builtIn = task.kind !== 'update' && trimmed !== old?.name && isBuiltInName(trimmed)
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
  const ready =
    trimmed &&
    !taken &&
    !builtIn &&
    (category !== NEW_GROUP || newGroup.trim()) &&
    (task.kind === 'rename' || chosen.size > 0)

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
              error={
                builtIn
                  ? t('Arciva has a look with this name itself. Choose another one.')
                  : taken
                    ? t('There is a look with this name already.')
                    : undefined
              }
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
                  <option value={NEW_GROUP}>{t('New group…')}</option>
                </select>
              )}
            </Field>
            {category === NEW_GROUP ? (
              <Field label={t('Name of the group')}>
                {(field) => (
                  <input
                    {...field}
                    autoFocus
                    value={newGroup}
                    onChange={(event) => setNewGroup(event.target.value)}
                    maxLength={40}
                    autoComplete="off"
                  />
                )}
              </Field>
            ) : null}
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
                    'The edits of this photo together with its look “{name}”, as you see them now. Its crop, layers and retouching stay with it.',
                    { name: state.look.name }
                  )
                : t('The edits of this photo. Its crop, layers and retouching stay with it.')}
            </p>
            {state && mixesDetails(state, chosen) ? (
              <p className="field-hint">
                {t(
                  'Fine details can look slightly different, because “{name}” also changes sharpness or clarity.',
                  { name: state.look?.name ?? '' }
                )}
              </p>
            ) : null}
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
