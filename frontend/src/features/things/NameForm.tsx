import { useId, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import Field from '../../components/Field'
import { fetchSubjects, type ThingKind } from '../../shared/api/things'
import { SUBJECTS_KEY } from './keys'
import { namesFor } from './names'
import { t } from '../../shared/i18n'

/** Asks who or which one it is, and offers the names that are known. */
export default function NameForm({
  kind,
  name,
  busy,
  onSave,
}: {
  kind: ThingKind
  name: string | null
  busy: boolean
  onSave: (name: string) => void
}) {
  const id = useId()
  const [text, setText] = useState(name ?? '')
  const { data } = useQuery({ queryKey: SUBJECTS_KEY, queryFn: fetchSubjects })
  const names = namesFor(kind, data)
  const wanted = text.trim()
  const same = (other: string | null) => other?.toLowerCase() === wanted.toLowerCase()
  const known = !same(name) && names.some(same)
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (wanted && !busy) onSave(wanted)
      }}
    >
      <Field
        hint={known ? t('You have this name already. Both become one.') : undefined}
        label={kind === 'person' ? t('Who is this?') : t('Which one is this?')}
      >
        {(field) => (
          <input
            {...field}
            value={text}
            maxLength={80}
            list={`${id}-names`}
            autoComplete="off"
            enterKeyHint="done"
            placeholder={kind === 'person' ? t('Anna') : t('My red bicycle')}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      <datalist id={`${id}-names`}>
        {names.map((one) => (
          <option key={one} value={one} />
        ))}
      </datalist>
      <button
        type="submit"
        className="btn btn--primary"
        disabled={busy || !wanted || wanted === name}
      >
        {busy ? t('Saving…') : t('Save name')}
      </button>
    </form>
  )
}
