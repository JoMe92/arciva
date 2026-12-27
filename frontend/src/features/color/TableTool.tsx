import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  fetchLookupTables,
  lookupTableOfEdits,
  type LookupTable,
} from '../../shared/api/lookupTables'
import { LookPreview } from '../workspace/components/LookPreview'
import { SliderControl, type SliderEvents } from '../workspace/components/QuickFixSlider'
import {
  createDefaultQuickFixState,
  renderedPayload,
  type QuickFixLutState,
  type QuickFixState,
} from '../workspace/quickFixState'
import { TABLES_KEY } from './colorValues'
import { TABLE_FILES, useTableImport } from './useTableImport'
import { t } from '../../shared/i18n'
import { formatPercent } from '../../shared/format'
import LoadFailed from '../../components/LoadFailed'

/** Each small picture needs its table, which takes time and memory. */
const MOST_PICTURES = 12
/** What a table can hold: the same for each place in the photo. */
const TABLE_GROUPS = [
  'exposure',
  'color',
  'levels',
  'curves',
  'hsl',
  'pointColors',
  'blackWhite',
  'colorGrading',
  'splitToning',
  'lut',
] as const satisfies (keyof QuickFixState)[]

/** Only the edits that become part of a table, or null if there are none. */
export function editsForTable(state: QuickFixState): Record<string, unknown> | null {
  const chosen = Object.fromEntries(TABLE_GROUPS.map((group) => [group, state[group]]))
  return renderedPayload({ ...createDefaultQuickFixState(), ...chosen })
}

const withTable = (lut: QuickFixLutState): QuickFixState => ({
  ...createDefaultQuickFixState(),
  lut,
})

/** Gives a photo the colors of a lookup table, and makes tables of edits. */
export function TableTool({
  state,
  photo,
  disabled,
  onChange,
  onSlide,
  sliderEvents,
}: {
  state: QuickFixState
  photo?: { id: string; thumbSrc?: string | null } | null
  disabled: boolean
  onChange: (lut: QuickFixLutState | null) => void
  onSlide: (updater: (prev: QuickFixState) => QuickFixState) => void
  sliderEvents: SliderEvents
}) {
  const queryClient = useQueryClient()
  const { lut } = state
  const {
    data: tables,
    isError,
    refetch,
  } = useQuery({
    queryKey: TABLES_KEY,
    queryFn: fetchLookupTables,
  })
  const choose = ({ content, name }: Pick<LookupTable, 'content' | 'name'>) =>
    onChange({ content, name, intensity: lut?.intensity ?? 1 })
  const fileRef = useRef<HTMLInputElement | null>(null)
  const files = useTableImport((added) => choose(added[0]))
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const edits = editsForTable(state)
  const save = useMutation({
    mutationFn: () => lookupTableOfEdits(name.trim(), edits ?? {}),
    onSuccess: () => {
      setName('')
      setSaving(false)
      return queryClient.invalidateQueries({ queryKey: TABLES_KEY })
    },
  })

  const listed = tables ?? []
  const deleted = lut && tables && !listed.some(({ content }) => content === lut.content)
  const shown: Pick<LookupTable, 'content' | 'name'>[] = deleted ? [lut, ...listed] : listed
  const pictures = Boolean(photo?.thumbSrc) && shown.length <= MOST_PICTURES
  const option = (table: Pick<LookupTable, 'content' | 'name'> | null) => {
    const active = (table?.content ?? null) === (lut?.content ?? null)
    return (
      <button
        key={table?.content ?? 'none'}
        type="button"
        role="radio"
        aria-checked={active}
        disabled={disabled}
        onClick={() => (table ? choose(table) : onChange(null))}
        title={table?.name}
        className={`flex min-w-0 flex-col overflow-hidden rounded-tile border text-left text-footnote font-semibold disabled:opacity-60 ${
          active
            ? 'border-primary bg-surface-muted ring-1 ring-primary'
            : 'border-border bg-surface'
        }`}
      >
        {pictures && photo?.thumbSrc ? (
          <LookPreview
            photoId={photo.id}
            src={photo.thumbSrc}
            name={`table:${table?.content}`}
            look={table ? withTable({ ...table, intensity: 1 }) : createDefaultQuickFixState()}
            film={state.film}
          />
        ) : null}
        <span className="flex min-h-8 w-full items-center px-2 pointer-coarse:min-h-control">
          <span className="truncate">{table?.name ?? t('None')}</span>
        </span>
      </button>
    )
  }

  const error = files.error ?? (save.isError ? save.error.message : null)
  return (
    <div className="space-y-4 text-text">
      {shown.length ? (
        <div role="radiogroup" aria-label={t('Lookup table')} className="grid grid-cols-3 gap-2">
          {[null, ...shown].map(option)}
        </div>
      ) : (
        <p className="text-xs text-text-muted">
          {t(
            'A lookup table (LUT) gives the finished photo the colors of a film or of a style. Import a file, or make one of the edits of a photo.'
          )}
        </p>
      )}
      {lut ? (
        <SliderControl
          label={t('Strength')}
          value={lut.intensity}
          min={0}
          max={1}
          initial={1}
          steps={100}
          format={(value) => formatPercent(value)}
          disabled={disabled}
          onChange={(intensity) =>
            onSlide((prev) => (prev.lut ? { ...prev, lut: { ...prev.lut, intensity } } : prev))
          }
          {...sliderEvents}
        />
      ) : null}
      <input
        ref={fileRef}
        type="file"
        hidden
        multiple
        accept={TABLE_FILES}
        aria-label={t('File of a lookup table')}
        onChange={(event) => {
          files.add([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
      <button
        type="button"
        disabled={disabled || files.busy}
        onClick={() => fileRef.current?.click()}
        className="btn btn--secondary w-full"
      >
        {files.busy ? t('Importing…') : t('Import a lookup table…')}
      </button>
      {edits && !saving ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setSaving(true)}
          className="btn btn--plain btn--compact w-full"
        >
          {t('Make one of the colors of this photo…')}
        </button>
      ) : null}
      {edits && saving ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim() && !save.isPending) save.mutate()
          }}
        >
          <label className="field-label">
            {t('Save the colors of this photo as a lookup table')}
            <span className="flex gap-2">
              <input
                className="field min-w-0 flex-1"
                value={name}
                maxLength={80}
                placeholder={t('Name')}
                enterKeyHint="done"
                autoComplete="off"
                onChange={(event) => setName(event.target.value)}
              />
              <button
                type="submit"
                disabled={disabled || !name.trim() || save.isPending}
                className="btn btn--secondary"
              >
                {save.isPending ? t('Saving…') : t('Save')}
              </button>
            </span>
          </label>
          <p className="field-hint">
            {t('Tones and colors only: no crop, layers, sharpness, grain or vignette.')}
          </p>
        </form>
      ) : null}
      {isError ? (
        <LoadFailed onRetry={refetch}>{t('Your lookup tables could not be loaded.')}</LoadFailed>
      ) : null}
      {error ? (
        <p role="alert" className="field-error">
          {error}
        </p>
      ) : null}
      <p className="text-xs">
        <Link to="/color-profiles" className="font-semibold underline">
          {t('Manage lookup tables')}
        </Link>
      </p>
    </div>
  )
}
