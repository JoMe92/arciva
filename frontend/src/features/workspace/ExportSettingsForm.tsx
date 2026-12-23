import { useState, type ReactNode } from 'react'
import type { ExportSharpening, WatermarkPlace } from '../../shared/api/exports'
import type { ExportSettingsSnapshot } from './exportPresets'

const MIN_LONG_EDGE = 256
const MAX_LONG_EDGE = 12_000
const QUALITIES = [70, 80, 90, 100]

const control =
  'h-11 w-full rounded-[14px] border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 text-[14px]'

export function longEdgeError({ sizeMode, longEdge }: ExportSettingsSnapshot) {
  if (sizeMode === 'original' || (longEdge >= MIN_LONG_EDGE && longEdge <= MAX_LONG_EDGE)) {
    return null
  }
  return `Choose between ${MIN_LONG_EDGE} and ${MAX_LONG_EDGE} px.`
}

const MIN_FILE_KB = 50
const MAX_FILE_KB = 100_000

export function fileLimitError({ outputFormat, maxFileKb }: ExportSettingsSnapshot) {
  if (outputFormat !== 'JPEG' || maxFileKb === null) return null
  if (maxFileKb >= MIN_FILE_KB && maxFileKb <= MAX_FILE_KB) return null
  return `Choose between ${MIN_FILE_KB} and ${MAX_FILE_KB} KB.`
}

/** The parts the server knows. */
const NAME_PARTS = ['name', 'number', 'date', 'time', 'project', 'camera']
const NAME_CHOICES = [
  { pattern: '', label: 'As the original' },
  { pattern: '{name}-{number}', label: 'Original and number' },
  { pattern: '{date}-{number}', label: 'Date and number' },
  { pattern: '{project}-{number}', label: 'Project and number' },
]

export function namePatternError({ namePattern }: ExportSettingsSnapshot) {
  const unknown = [...namePattern.matchAll(/\{([^{}]*)\}/g)].find(
    ([, part]) => !NAME_PARTS.includes(part)
  )
  return unknown ? `${unknown[0]} is unknown.` : null
}

export const exportSettingsError = (settings: ExportSettingsSnapshot) =>
  longEdgeError(settings) ?? fileLimitError(settings) ?? namePatternError(settings)

function Problem({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="mt-1 text-[12px] text-[var(--danger,#C73A37)]">
      {children}
    </p>
  ) : null
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-[13px] font-medium">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  )
}

/** Every setting of an export. */
export function ExportSettingsForm({
  settings,
  onChange,
  hasPairs,
}: {
  settings: ExportSettingsSnapshot
  onChange: (patch: Partial<ExportSettingsSnapshot>) => void
  /** Some photos exist as RAW and JPEG. */
  hasPairs: boolean
}) {
  const error = longEdgeError(settings)
  const nameError = namePatternError(settings)
  const limitError = fileLimitError(settings)
  const [ownName, setOwnName] = useState(
    () => !NAME_CHOICES.some(({ pattern }) => pattern === settings.namePattern)
  )
  const { watermark } = settings
  const changeMark = (patch: Partial<typeof watermark>) =>
    onChange({ watermark: { ...watermark, ...patch } })
  const sheet = settings.contactSheetEnabled ? settings.contactSheetFormat : ''
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Format">
        <select
          value={settings.outputFormat}
          onChange={(event) =>
            onChange({ outputFormat: event.target.value as typeof settings.outputFormat })
          }
          className={control}
        >
          <option value="JPEG">JPEG</option>
          <option value="PNG">PNG</option>
          <option value="TIFF">TIFF</option>
        </select>
      </Field>
      {settings.outputFormat === 'JPEG' || sheet === 'JPEG' ? (
        <Field label="JPEG quality">
          <select
            value={settings.jpegQuality}
            onChange={(event) => onChange({ jpegQuality: Number(event.target.value) })}
            className={control}
          >
            {QUALITIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <div>
        <Field label="Longest side in pixels">
          <input
            type="number"
            inputMode="numeric"
            min={MIN_LONG_EDGE}
            max={MAX_LONG_EDGE}
            placeholder="Original size"
            value={settings.sizeMode === 'resize' ? settings.longEdge || '' : ''}
            onChange={(event) =>
              onChange(
                event.target.value
                  ? { sizeMode: 'resize', longEdge: Number(event.target.value) }
                  : { sizeMode: 'original' }
              )
            }
            aria-invalid={Boolean(error)}
            className={control}
          />
        </Field>
        <Problem>{error}</Problem>
      </div>
      <Field label="Contact sheet">
        <select
          value={sheet}
          onChange={(event) => {
            const format = event.target.value as typeof settings.contactSheetFormat | ''
            onChange(
              format
                ? { contactSheetEnabled: true, contactSheetFormat: format }
                : { contactSheetEnabled: false }
            )
          }}
          className={control}
        >
          <option value="">None</option>
          <option value="PDF">PDF</option>
          <option value="JPEG">JPEG</option>
          <option value="TIFF">TIFF</option>
        </select>
      </Field>
      {hasPairs ? (
        <Field label="Pairs of RAW and JPEG">
          <select
            value={settings.rawHandling}
            onChange={(event) =>
              onChange({ rawHandling: event.target.value as typeof settings.rawHandling })
            }
            className={control}
          >
            <option value="developed">Use the JPEG of the camera</option>
            <option value="raw">Develop the RAW file</option>
          </select>
        </Field>
      ) : null}
      {settings.outputFormat === 'JPEG' ? (
        <div>
          <Field label="Largest file in KB">
            <input
              type="number"
              inputMode="numeric"
              min={MIN_FILE_KB}
              max={MAX_FILE_KB}
              placeholder="No limit"
              value={settings.maxFileKb ?? ''}
              onChange={(event) =>
                onChange({ maxFileKb: event.target.value ? Number(event.target.value) : null })
              }
              aria-invalid={Boolean(limitError)}
              className={control}
            />
          </Field>
          <Problem>{limitError}</Problem>
        </div>
      ) : null}
      <Field label="Sharpen for the output">
        <select
          value={settings.sharpening}
          onChange={(event) => onChange({ sharpening: event.target.value as ExportSharpening })}
          className={control}
        >
          <option value="none">Off</option>
          <option value="low">Low</option>
          <option value="standard">Standard</option>
          <option value="high">High, for matte paper</option>
        </select>
      </Field>
      <Field label="File names">
        <select
          value={ownName ? 'own' : settings.namePattern}
          onChange={(event) => {
            const own = event.target.value === 'own'
            setOwnName(own)
            onChange({ namePattern: own ? settings.namePattern || '{name}' : event.target.value })
          }}
          className={control}
        >
          {NAME_CHOICES.map(({ pattern, label }) => (
            <option key={pattern} value={pattern}>
              {label}
            </option>
          ))}
          <option value="own">Own pattern</option>
        </select>
      </Field>
      {ownName ? (
        <div className="sm:col-span-2">
          <Field label="Pattern of the names">
            <input
              value={settings.namePattern}
              maxLength={120}
              autoCapitalize="off"
              spellCheck={false}
              onChange={(event) => onChange({ namePattern: event.target.value })}
              aria-invalid={Boolean(nameError)}
              className={control}
            />
          </Field>
          <Problem>{nameError}</Problem>
          <p className="mt-1 text-[12px] text-[var(--text-muted,#6B645B)]">
            Possible: {NAME_PARTS.map((part) => `{${part}}`).join(' ')}
          </p>
        </div>
      ) : null}
      <div className="sm:col-span-2">
        <Field label="Watermark">
          <input
            value={watermark.text}
            maxLength={100}
            placeholder="None"
            onChange={(event) => changeMark({ text: event.target.value })}
            className={control}
          />
        </Field>
      </div>
      {watermark.text.trim() ? (
        <>
          <Field label="Place of the watermark">
            <select
              value={watermark.place}
              onChange={(event) => changeMark({ place: event.target.value as WatermarkPlace })}
              className={control}
            >
              <option value="bottom-right">Bottom right</option>
              <option value="bottom-left">Bottom left</option>
              <option value="top-right">Top right</option>
              <option value="top-left">Top left</option>
              <option value="center">Centre</option>
            </select>
          </Field>
          <Field label="Colour of the watermark">
            <select
              value={watermark.tone}
              onChange={(event) =>
                changeMark({ tone: event.target.value as typeof watermark.tone })
              }
              className={control}
            >
              <option value="light">White</option>
              <option value="dark">Black</option>
            </select>
          </Field>
          <Field label={`Width of the watermark: ${Math.round(watermark.size * 100)} %`}>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={Math.round(watermark.size * 100)}
              onChange={(event) => changeMark({ size: Number(event.target.value) / 100 })}
              className="h-11 w-full accent-[var(--primary,#A56A4A)]"
            />
          </Field>
          <Field label={`Opacity of the watermark: ${Math.round(watermark.opacity * 100)} %`}>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={Math.round(watermark.opacity * 100)}
              onChange={(event) => changeMark({ opacity: Number(event.target.value) / 100 })}
              className="h-11 w-full accent-[var(--primary,#A56A4A)]"
            />
          </Field>
        </>
      ) : null}
    </div>
  )
}
