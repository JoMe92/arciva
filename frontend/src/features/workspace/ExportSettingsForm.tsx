import type { ReactNode } from 'react'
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
        {error ? (
          <p role="alert" className="mt-1 text-[12px] text-[var(--danger,#C73A37)]">
            {error}
          </p>
        ) : null}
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
    </div>
  )
}
