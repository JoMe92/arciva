import { useId, useState, type FormEvent, type HTMLAttributes, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getAsset } from '../../shared/api/assets'
import { listFilmData, type FilmData, type FilmDataChange } from '../../shared/api/hub'
import Field from '../Field'
import Loading from '../Loading'
import Section from '../Section'
import ModalShell from './ModalShell'
import { t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'
import LoadFailed from '../LoadFailed'

const FORM_ID = 'film-data-form'

type Name = keyof FilmData
type Fields = Record<Name | 'first_frame', string>
type FieldInfo = {
  name: Name
  label: string
  example: string
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode']
  maxLength?: number
}

const EXPOSURE: FieldInfo[] = [
  { name: 'camera', label: t('Camera'), example: 'Nikon FM2', maxLength: 100 },
  { name: 'lens', label: t('Lens'), example: t('50mm f/1.8'), maxLength: 100 },
  { name: 'aperture', label: t('Aperture'), example: '5.6', inputMode: 'decimal', maxLength: 8 },
  { name: 'shutter', label: t('Exposure time'), example: '1/125', maxLength: 16 },
]
const FILM: FieldInfo[] = [
  { name: 'stock', label: t('Film'), example: 'Kodak Portra 400', maxLength: 100 },
  { name: 'iso', label: t('Exposed at ISO'), example: '400', inputMode: 'numeric', maxLength: 7 },
  { name: 'format', label: t('Format'), example: t('35 mm'), maxLength: 40 },
  { name: 'roll', label: t('Roll'), example: '2026-07', maxLength: 60 },
]
const LAB: FieldInfo[] = [
  { name: 'process', label: t('Development'), example: t('C-41, +1 stop'), maxLength: 200 },
  { name: 'lab', label: t('Lab'), example: t('Own darkroom'), maxLength: 100 },
  { name: 'scanner', label: t('Scanner'), example: 'Epson V600', maxLength: 100 },
]
/** Without photos of the user, these help with the first ones. */
const COMMON: Partial<Record<Name, string[]>> = {
  stock: [
    'Kodak Portra 160',
    'Kodak Portra 400',
    'Kodak Portra 800',
    'Kodak Gold 200',
    'Kodak ColorPlus 200',
    'Kodak UltraMax 400',
    'Kodak Ektar 100',
    'Kodak Ektachrome E100',
    'Kodak Tri-X 400',
    'Kodak T-Max 100',
    'Kodak T-Max 400',
    'Fujifilm Superia X-TRA 400',
    'Fujifilm Velvia 50',
    'Fujifilm Provia 100F',
    'Fujifilm Neopan Acros 100 II',
    'Ilford HP5 Plus 400',
    'Ilford FP4 Plus 125',
    'Ilford Delta 100',
    'Ilford Delta 3200',
    'Ilford XP2 Super 400',
    'Fomapan 100',
    'Fomapan 400',
    'CineStill 800T',
  ],
  format: [
    t('35 mm'),
    '6 × 4.5',
    '6 × 6',
    '6 × 7',
    '6 × 9',
    t('4 × 5 in'),
    t('Half frame'),
    '110',
    'APS',
  ],
  process: ['C-41', 'E-6', 'ECN-2', t('Black and white')],
}

const NUMBERS: Name[] = ['iso', 'aperture', 'frame']
const tidy = (text: string) => text.trim().split(/\s+/).join(' ')

function fieldsOf(film: FilmData | null): Fields {
  const names = [...EXPOSURE, ...FILM, ...LAB].map(({ name }) => name)
  const fields = Object.fromEntries(
    [...names, 'frame' as const].map((name) => [name, String(film?.[name] ?? '')])
  )
  return { ...fields, first_frame: '' } as Fields
}

/** Only what is different, or null if a number makes no sense. */
export function changeOf(before: Fields, now: Fields): FilmDataChange | null {
  const film: Record<string, string | number | null> = {}
  for (const name of Object.keys(before) as (keyof Fields)[]) {
    const value = tidy(now[name])
    if (name === 'first_frame' || value === tidy(before[name])) continue
    if (!NUMBERS.includes(name)) film[name] = value
    else if (!value) film[name] = null
    else {
      const number = Number(value.replace(',', '.').replace(/^f\/?/i, ''))
      if (!(number >= 0) || (name !== 'aperture' && !Number.isInteger(number))) return null
      film[name] = number
    }
  }
  const change: FilmDataChange = Object.keys(film).length ? { film } : {}
  const first = tidy(now.first_frame)
  if (first) {
    if (!/^\d+$/.test(first)) return null
    change.first_frame = Number(first)
  }
  return change
}

type Props = {
  /** In the order they are shown, which is the order on the roll. */
  photoIds: string[]
  /** Rejects with the reason if the data could not be changed. */
  onChange: (change: FilmDataChange) => Promise<void>
  onClose: () => void
}

/** Film, camera and frame of one or many photos. */
export default function FilmDataDialog(props: Props) {
  const [first] = props.photoIds
  const single = props.photoIds.length === 1
  const { data, error, refetch } = useQuery({
    queryKey: ['film-data-of', first],
    queryFn: () => getAsset(first),
    enabled: single,
    // The fields start with these values, so they must be new and must not change.
    gcTime: 0,
    staleTime: Infinity,
  })
  if (!single) return <FilmDataForm {...props} before={fieldsOf(null)} />
  if (data) return <FilmDataForm {...props} before={fieldsOf(data.film ?? null)} />
  return (
    <ModalShell title={t('Film data')} onClose={props.onClose}>
      {error ? (
        <LoadFailed onRetry={refetch}>
          {t('The film data of the photo could not be loaded.')}
        </LoadFailed>
      ) : (
        <Loading>{t('Loading the film data…')}</Loading>
      )}
    </ModalShell>
  )
}

function FilmDataForm({ photoIds, onChange, onClose, before }: Props & { before: Fields }) {
  const single = photoIds.length === 1
  const id = useId()
  const [fields, setFields] = useState(before)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { data: known } = useQuery({ queryKey: ['film-data'], queryFn: listFilmData, staleTime: 0 })
  const change = changeOf(before, fields)
  const changed = change === null || Object.keys(change).length > 0

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !changed) return
    if (!change) {
      setError(t('Please enter numbers for ISO, aperture and frame.'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onChange(change)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('The film data could not be changed.'))
      setBusy(false)
    }
  }
  const input = (name: keyof Fields, example: string) => ({
    value: fields[name],
    placeholder: single || name === 'first_frame' ? example : t('Unchanged'),
    onChange: (event: { target: { value: string } }) =>
      setFields((now) => ({ ...now, [name]: event.target.value })),
  })
  const group = (title: string, list: FieldInfo[], more?: ReactNode) => (
    <Section title={title}>
      <div role="group" aria-label={title} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {list.map(({ name, label, example, ...limits }) => {
          const options = [...new Set([...(known?.[name] ?? []), ...(COMMON[name] ?? [])])]
          return (
            <Field key={name} label={label}>
              {(field) => (
                <>
                  <input
                    {...field}
                    {...input(name, example)}
                    {...limits}
                    autoComplete="off"
                    list={options.length ? `${id}-${name}` : undefined}
                  />
                  {options.length ? (
                    <datalist id={`${id}-${name}`}>
                      {options.map((option) => (
                        <option key={option} value={option} />
                      ))}
                    </datalist>
                  ) : null}
                </>
              )}
            </Field>
          )
        })}
        {more}
      </div>
    </Section>
  )

  return (
    <ModalShell
      title={t('Film data')}
      subtitle={single ? undefined : countPhotos(photoIds.length)}
      onClose={onClose}
      closeDisabled={busy}
      formId={FORM_ID}
      primaryLabel={busy ? t('Saving…') : t('Save')}
      primaryDisabled={busy || !changed}
    >
      <form id={FORM_ID} onSubmit={submit}>
        {group(
          t('Film'),
          FILM,
          <Field
            label={
              single ? t('Frame', undefined, 'number') : t('Number the frames, beginning with')
            }
          >
            {(field) => (
              <input
                {...field}
                {...input(single ? 'frame' : 'first_frame', single ? '12' : '1')}
                inputMode="numeric"
                maxLength={6}
              />
            )}
          </Field>
        )}
        {group(t('Camera'), EXPOSURE)}
        {group(t('Lab and scan'), LAB)}
        <p className="mt-6 text-footnote text-text-muted">
          {single
            ? t(
                'The original files are not changed. The search finds this data, and exports contain it.'
              )
            : t(
                'Empty fields stay as they are. The original files are not changed. The search finds this data, and exports contain it.'
              )}
        </p>
        {error ? (
          <p role="alert" className="message message--danger mt-4">
            {error}
          </p>
        ) : null}
      </form>
    </ModalShell>
  )
}
