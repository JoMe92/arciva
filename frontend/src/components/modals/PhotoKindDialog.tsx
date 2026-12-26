import { useState, type FormEvent } from 'react'
import type { PhotoKind } from '../../shared/api/photoKind'
import { countPhotos } from '../../shared/countPhotos'
import { t } from '../../shared/i18n'
import { isKind, kindLabelOf, PHOTO_KINDS } from '../../shared/photoKinds'
import ModalShell from './ModalShell'

const FORM_ID = 'photo-kind-form'

/** What photos of a phone show, if Arciva was wrong about it. */
export default function PhotoKindDialog({
  count,
  kinds,
  onChange,
  onClose,
}: {
  count: number
  /** What the photos have now. */
  kinds: (string | null | undefined)[]
  /** Rejects with the reason if the photos could not be changed. */
  onChange: (kind: PhotoKind | null) => Promise<void>
  onClose: () => void
}) {
  const [first = 'photo', ...others] = new Set(kinds.map((kind) => kind ?? 'photo'))
  const [chosen, setChosen] = useState<PhotoKind | 'auto' | null>(
    !others.length && isKind(first) ? first : null
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !chosen) return
    setBusy(true)
    try {
      await onChange(chosen === 'auto' ? null : chosen)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('The photos could not be changed.'))
      setBusy(false)
    }
  }

  const choice = (value: PhotoKind | 'auto', label: string) => (
    <label key={value} className="flex min-h-control items-center gap-3 text-body">
      <input
        type="radio"
        className="accent-primary"
        name="kind"
        checked={chosen === value}
        onChange={() => setChosen(value)}
      />
      {label}
    </label>
  )
  return (
    <ModalShell
      title={t('Kind of photo')}
      onClose={onClose}
      formId={FORM_ID}
      primaryLabel={busy ? t('Saving…') : t('Save')}
      primaryDisabled={busy || !chosen}
    >
      <form id={FORM_ID} onSubmit={submit} className="space-y-1">
        <fieldset disabled={busy}>
          <legend className="field-hint mb-2">
            {t('What do {photos} show?', { photos: countPhotos(count) })}
          </legend>
          {PHOTO_KINDS.map((kind) => choice(kind, kindLabelOf(kind)))}
          {choice('auto', t('Let Arciva find it out again'))}
        </fieldset>
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
      </form>
    </ModalShell>
  )
}
