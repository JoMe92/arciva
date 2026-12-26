import { useState, type ReactNode } from 'react'
import type { ExportSharpening, WatermarkPlace } from '../../shared/api/exports'
import { hasQuality, type ExportSettingsSnapshot } from './exportPresets'
import { formatPercent } from '../../shared/format'
import { t } from '../../shared/i18n'

const MIN_LONG_EDGE = 256
const MAX_LONG_EDGE = 12_000
const QUALITIES = [70, 80, 90, 100]

export function longEdgeError({ sizeMode, longEdge }: ExportSettingsSnapshot) {
  if (sizeMode === 'original' || (longEdge >= MIN_LONG_EDGE && longEdge <= MAX_LONG_EDGE)) {
    return null
  }
  return t('Choose between {MIN_LONG_EDGE} and {MAX_LONG_EDGE} px.', {
    MIN_LONG_EDGE,
    MAX_LONG_EDGE,
  })
}

const MIN_FILE_KB = 50
const MAX_FILE_KB = 100_000

export function fileLimitError({ outputFormat, maxFileKb }: ExportSettingsSnapshot) {
  if (outputFormat !== 'JPEG' || maxFileKb === null) return null
  if (maxFileKb >= MIN_FILE_KB && maxFileKb <= MAX_FILE_KB) return null
  return t('Choose between {MIN_FILE_KB} and {MAX_FILE_KB} KB.', { MIN_FILE_KB, MAX_FILE_KB })
}

/** The parts the server knows. */
const NAME_PARTS = ['name', 'number', 'date', 'time', 'project', 'camera']
const NAME_CHOICES = [
  { pattern: '', label: t('As the original') },
  { pattern: '{name}-{number}', label: t('Original and number') },
  { pattern: '{date}-{number}', label: t('Date and number') },
  { pattern: '{project}-{number}', label: t('Project and number') },
]

export function namePatternError({ namePattern }: ExportSettingsSnapshot) {
  const unknown = [...namePattern.matchAll(/\{([^{}]*)\}/g)].find(
    ([, part]) => !NAME_PARTS.includes(part)
  )
  return unknown ? t('{value} is unknown.', { value: unknown[0] }) : null
}

export const exportSettingsError = (settings: ExportSettingsSnapshot) =>
  longEdgeError(settings) ?? fileLimitError(settings) ?? namePatternError(settings)

function Problem({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="field-error">
      {children}
    </p>
  ) : null
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field-label">
      {label}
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
      <Field label={t('Format')}>
        <select
          value={settings.outputFormat}
          onChange={(event) =>
            onChange({ outputFormat: event.target.value as typeof settings.outputFormat })
          }
          className="field"
        >
          <option value="JPEG">{'JPEG'}</option>
          <option value="PNG">{'PNG'}</option>
          <option value="TIFF">{'TIFF'}</option>
          <option value="AVIF">{t('AVIF, smaller than JPEG')}</option>
        </select>
      </Field>
      {hasQuality(settings) ? (
        <Field label={settings.outputFormat === 'AVIF' ? t('Quality') : t('JPEG quality')}>
          <select
            value={settings.jpegQuality}
            onChange={(event) => onChange({ jpegQuality: Number(event.target.value) })}
            className="field"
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
        <Field label={t('Longest side in pixels')}>
          <input
            type="number"
            inputMode="numeric"
            min={MIN_LONG_EDGE}
            max={MAX_LONG_EDGE}
            placeholder={t('Original size')}
            value={settings.sizeMode === 'resize' ? settings.longEdge || '' : ''}
            onChange={(event) =>
              onChange(
                event.target.value
                  ? { sizeMode: 'resize', longEdge: Number(event.target.value) }
                  : { sizeMode: 'original' }
              )
            }
            aria-invalid={Boolean(error)}
            className="field"
          />
        </Field>
        <Problem>{error}</Problem>
      </div>
      <Field label={t('Contact sheet')}>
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
          className="field"
        >
          <option value="">{t('None', undefined, 'contact sheet')}</option>
          <option value="PDF">{t('PDF')}</option>
          <option value="JPEG">{'JPEG'}</option>
          <option value="TIFF">{'TIFF'}</option>
        </select>
      </Field>
      {hasPairs ? (
        <Field label={t('Pairs of RAW and JPEG')}>
          <select
            value={settings.rawHandling}
            onChange={(event) =>
              onChange({ rawHandling: event.target.value as typeof settings.rawHandling })
            }
            className="field"
          >
            <option value="developed">{t('Use the JPEG of the camera')}</option>
            <option value="raw">{t('Develop the RAW file')}</option>
          </select>
        </Field>
      ) : null}
      {settings.outputFormat === 'JPEG' ? (
        <div>
          <Field label={t('Largest file in KB')}>
            <input
              type="number"
              inputMode="numeric"
              min={MIN_FILE_KB}
              max={MAX_FILE_KB}
              placeholder={t('No limit')}
              value={settings.maxFileKb ?? ''}
              onChange={(event) =>
                onChange({ maxFileKb: event.target.value ? Number(event.target.value) : null })
              }
              aria-invalid={Boolean(limitError)}
              className="field"
            />
          </Field>
          <Problem>{limitError}</Problem>
        </div>
      ) : null}
      <Field label={t('Sharpen for the output')}>
        <select
          value={settings.sharpening}
          onChange={(event) => onChange({ sharpening: event.target.value as ExportSharpening })}
          className="field"
        >
          <option value="none">{t('Off')}</option>
          <option value="low">{t('Low')}</option>
          <option value="standard">{t('Standard')}</option>
          <option value="high">{t('High, for matte paper')}</option>
        </select>
      </Field>
      <Field label={t('File names')}>
        <select
          value={ownName ? 'own' : settings.namePattern}
          onChange={(event) => {
            const own = event.target.value === 'own'
            setOwnName(own)
            onChange({ namePattern: own ? settings.namePattern || '{name}' : event.target.value })
          }}
          className="field"
        >
          {NAME_CHOICES.map(({ pattern, label }) => (
            <option key={pattern} value={pattern}>
              {label}
            </option>
          ))}
          <option value="own">{t('Own pattern')}</option>
        </select>
      </Field>
      {ownName ? (
        <div className="sm:col-span-2">
          <Field label={t('Pattern of the names')}>
            <input
              value={settings.namePattern}
              maxLength={120}
              autoCapitalize="off"
              spellCheck={false}
              onChange={(event) => onChange({ namePattern: event.target.value })}
              aria-invalid={Boolean(nameError)}
              className="field"
            />
          </Field>
          <Problem>{nameError}</Problem>
          <p className="field-hint">
            {t('Possible: {value}', { value: NAME_PARTS.map((part) => `{${part}}`).join(' ') })}
          </p>
        </div>
      ) : null}
      <div className="sm:col-span-2">
        <Field label={t('Watermark')}>
          <input
            value={watermark.text}
            maxLength={100}
            placeholder={t('None', undefined, 'text')}
            onChange={(event) => changeMark({ text: event.target.value })}
            className="field"
          />
        </Field>
      </div>
      {watermark.text.trim() ? (
        <>
          <Field label={t('Place of the watermark')}>
            <select
              value={watermark.place}
              onChange={(event) => changeMark({ place: event.target.value as WatermarkPlace })}
              className="field"
            >
              <option value="bottom-right">{t('Bottom right')}</option>
              <option value="bottom-left">{t('Bottom left')}</option>
              <option value="top-right">{t('Top right')}</option>
              <option value="top-left">{t('Top left')}</option>
              <option value="center">{t('Centre')}</option>
            </select>
          </Field>
          <Field label={t('Colour of the watermark')}>
            <select
              value={watermark.tone}
              onChange={(event) =>
                changeMark({ tone: event.target.value as typeof watermark.tone })
              }
              className="field"
            >
              <option value="light">{t('White')}</option>
              <option value="dark">{t('Black')}</option>
            </select>
          </Field>
          <Field
            label={t('Width of the watermark: {value}', {
              value: formatPercent(watermark.size),
            })}
          >
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={Math.round(watermark.size * 100)}
              onChange={(event) => changeMark({ size: Number(event.target.value) / 100 })}
              className="h-control w-full accent-primary"
            />
          </Field>
          <Field
            label={t('Opacity of the watermark: {value}', {
              value: formatPercent(watermark.opacity),
            })}
          >
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={Math.round(watermark.opacity * 100)}
              onChange={(event) => changeMark({ opacity: Number(event.target.value) / 100 })}
              className="h-control w-full accent-primary"
            />
          </Field>
        </>
      ) : null}
    </div>
  )
}
