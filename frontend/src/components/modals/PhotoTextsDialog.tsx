import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getAsset } from '../../shared/api/assets'
import type { PhotoTextsChange } from '../../shared/api/hub'
import Loading from '../Loading'
import Field from '../Field'
import ModalShell from './ModalShell'
import { t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'
import LoadFailed from '../LoadFailed'

const FORM_ID = 'photo-texts-form'
const EMPTY = { title: '', caption: '', copyright: '', keywords: '', remove: '' }
type Fields = typeof EMPTY

const tidy = (text: string) => text.trim().split(/\s+/).join(' ')
const words = (text: string) =>
  text
    .split(/[,;\n]/)
    .map(tidy)
    .filter(Boolean)

/** Only what is different, so that all other texts stay connected with the file. */
function changeOf(before: Fields, now: Fields, single: boolean): PhotoTextsChange {
  const change: PhotoTextsChange = {}
  for (const name of ['title', 'caption', 'copyright'] as const) {
    if (tidy(now[name]) !== tidy(before[name])) change[name] = tidy(now[name])
  }
  const keywords = words(now.keywords)
  if (single) {
    if (keywords.join() !== words(before.keywords).join()) change.keywords = keywords
  } else {
    if (keywords.length) change.add_keywords = keywords
    if (words(now.remove).length) change.remove_keywords = words(now.remove)
  }
  return change
}

type Props = {
  photoIds: string[]
  /** Rejects with the reason if the texts could not be changed. */
  onChange: (change: PhotoTextsChange) => Promise<void>
  onClose: () => void
}

/** Title, caption, keywords and copyright of one or many photos. */
export default function PhotoTextsDialog(props: Props) {
  const [first] = props.photoIds
  const single = props.photoIds.length === 1
  const { data, error, refetch } = useQuery({
    queryKey: ['photo-texts', first],
    queryFn: () => getAsset(first),
    enabled: single,
    // The fields start with these texts, so they must be new and must not change.
    gcTime: 0,
    staleTime: Infinity,
  })
  if (!single) return <TextsForm {...props} before={EMPTY} />
  if (data) {
    const before = {
      title: data.title ?? '',
      caption: data.description ?? '',
      copyright: data.copyright ?? '',
      keywords: (data.keywords ?? []).join(', '),
      remove: '',
    }
    return <TextsForm {...props} before={before} />
  }
  return (
    <ModalShell title={t('Title and keywords')} onClose={props.onClose}>
      {error ? (
        <LoadFailed onRetry={refetch}>
          {t('The texts of the photo could not be loaded.')}
        </LoadFailed>
      ) : (
        <Loading>{t('Loading the texts…')}</Loading>
      )}
    </ModalShell>
  )
}

function TextsForm({ photoIds, onChange, onClose, before }: Props & { before: Fields }) {
  const single = photoIds.length === 1
  const [fields, setFields] = useState(before)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const change = changeOf(before, fields, single)
  const changed = Object.keys(change).length > 0

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !changed) return
    setBusy(true)
    setError(null)
    try {
      await onChange(change)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('The texts could not be changed.'))
      setBusy(false)
    }
  }
  const control = (name: keyof Fields) => ({
    value: fields[name],
    placeholder: single
      ? undefined
      : name === 'remove' || name === 'keywords'
        ? ''
        : t('Unchanged'),
    onChange: (event: { target: { value: string } }) =>
      setFields((now) => ({ ...now, [name]: event.target.value })),
  })

  return (
    <ModalShell
      title={t('Title and keywords')}
      subtitle={single ? undefined : countPhotos(photoIds.length)}
      onClose={onClose}
      closeDisabled={busy}
      formId={FORM_ID}
      primaryLabel={busy ? t('Saving…') : t('Save')}
      primaryDisabled={busy || !changed}
    >
      <form id={FORM_ID} onSubmit={submit} className="space-y-4">
        <Field label={t('Title')}>
          {(field) => <input {...field} maxLength={64} {...control('title')} />}
        </Field>
        <Field label={t('Caption')}>
          {(field) => (
            <textarea
              {...field}
              className="field resize-none"
              rows={3}
              maxLength={2000}
              {...control('caption')}
            />
          )}
        </Field>
        <Field label={single ? t('Keywords') : t('Add keywords')}>
          {(field) => <input {...field} autoCapitalize="none" {...control('keywords')} />}
        </Field>
        {single ? null : (
          <Field label={t('Remove keywords')}>
            {(field) => <input {...field} autoCapitalize="none" {...control('remove')} />}
          </Field>
        )}
        <Field label={t('Copyright')}>
          {(field) => <input {...field} maxLength={128} {...control('copyright')} />}
        </Field>
        <p className="field-hint">
          {single
            ? t(
                'Separate keywords with commas. The original files are not changed. Exports get the new texts.'
              )
            : t(
                'Separate keywords with commas. Empty fields stay as they are. The original files are not changed. Exports get the new texts.'
              )}
        </p>
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
      </form>
    </ModalShell>
  )
}
