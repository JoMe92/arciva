import { useState, type FormEvent } from 'react'
import type { PhotoKind } from '../../shared/api/photoKind'
import { countPhotos } from '../../shared/countPhotos'
import { t } from '../../shared/i18n'
import { isKind, kindLabelOf, PHOTO_KINDS } from '../../shared/photoKinds'
import OptionCards from '../OptionCards'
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

  return (
    <ModalShell
      title={t('Kind of photo')}
      onClose={onClose}
      formId={FORM_ID}
      primaryLabel={busy ? t('Saving…') : t('Save')}
      primaryDisabled={busy || !chosen}
    >
      <form id={FORM_ID} onSubmit={submit} className="space-y-3">
        <OptionCards
          legend={t('What do {photos} show?', { photos: countPhotos(count) })}
          name="kind"
          dense
          options={[
            ...PHOTO_KINDS.map((kind) => ({ value: kind, title: kindLabelOf(kind) })),
            { value: 'auto' as const, title: t('Let Arciva find it out again') },
          ]}
          value={chosen}
          disabled={busy}
          onChange={setChosen}
        />
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
      </form>
    </ModalShell>
  )
}
