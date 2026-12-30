import { useState } from 'react'
import Field from '../../components/Field'
import OptionCards from '../../components/OptionCards'
import SegmentedChoice from '../../components/SegmentedChoice'
import { SliderControl } from './components/QuickFixSlider'
import type { ExportSharpening, WatermarkPlace } from '../../shared/api/exports'
import { FULL_SIZE, hasQuality, type ExportSettingsSnapshot } from './exportPresets'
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

const own = (value: string) => ({ value, label: value })
const FORMATS = ['JPEG', 'PNG', 'TIFF', 'AVIF'].map(own) as {
  value: ExportSettingsSnapshot['outputFormat']
  label: string
}[]
const SHEETS: { value: '' | ExportSettingsSnapshot['contactSheetFormat']; label: string }[] = [
  { value: '', label: t('None', undefined, 'contact sheet') },
  { value: 'PDF', label: t('PDF') },
  { value: 'JPEG', label: 'JPEG' },
  { value: 'TIFF', label: 'TIFF' },
]
const PAIRS: { value: ExportSettingsSnapshot['rawHandling']; title: string }[] = [
  { value: 'developed', title: t('Use the JPEG of the camera') },
  { value: 'raw', title: t('Develop the RAW file') },
]
const SHARPENING: { value: ExportSharpening; label: string }[] = [
  { value: 'none', label: t('Off') },
  { value: 'low', label: t('Low') },
  { value: 'standard', label: t('Standard') },
  { value: 'high', label: t('High') },
]
const TONES: { value: ExportSettingsSnapshot['watermark']['tone']; label: string }[] = [
  { value: 'light', label: t('White') },
  { value: 'dark', label: t('Black') },
]

type SettingsProps = {
  settings: ExportSettingsSnapshot
  onChange: (patch: Partial<ExportSettingsSnapshot>) => void
  device: boolean
}

function SizeAndQuality({ settings, onChange, device }: SettingsProps) {
  return (
    <>
      {hasQuality(settings) ? (
        <SegmentedChoice
          label={settings.outputFormat === 'AVIF' ? t('Quality') : t('JPEG quality')}
          labelled
          name="export-quality"
          options={QUALITIES.map((value) => own(String(value)))}
          value={String(settings.jpegQuality)}
          onChange={(value) => onChange({ jpegQuality: Number(value) })}
        />
      ) : null}
      <div className={device ? undefined : 'grid gap-4 sm:grid-cols-2'}>
        <Field label={t('Longest side in pixels')} error={longEdgeError(settings)}>
          {(field) => (
            <input
              {...field}
              type="number"
              inputMode="numeric"
              min={MIN_LONG_EDGE}
              max={MAX_LONG_EDGE}
              placeholder={device ? t('Largest available size') : t('Original size')}
              value={settings.sizeMode === 'resize' ? settings.longEdge || '' : ''}
              onChange={(event) =>
                onChange(
                  event.target.value
                    ? { sizeMode: 'resize', longEdge: Number(event.target.value) }
                    : { sizeMode: 'original' }
                )
              }
            />
          )}
        </Field>
        {!device && settings.outputFormat === 'JPEG' ? (
          <Field label={t('Largest file in KB')} error={fileLimitError(settings)}>
            {(field) => (
              <input
                {...field}
                type="number"
                inputMode="numeric"
                min={MIN_FILE_KB}
                max={MAX_FILE_KB}
                placeholder={t('No limit')}
                value={settings.maxFileKb ?? ''}
                onChange={(event) =>
                  onChange({ maxFileKb: event.target.value ? Number(event.target.value) : null })
                }
              />
            )}
          </Field>
        ) : null}
      </div>
    </>
  )
}

export function ExportSettingsForm({
  settings,
  onChange,
  device,
  hasPairs,
}: SettingsProps & {
  /** Some photos exist as RAW and JPEG. */
  hasPairs: boolean
}) {
  const [writingPattern, setWritingPattern] = useState(false)
  const ownName =
    writingPattern || !NAME_CHOICES.some(({ pattern }) => pattern === settings.namePattern)
  const { watermark } = settings
  const changeMark = (patch: Partial<typeof watermark>) =>
    onChange({ watermark: { ...watermark, ...patch } })
  const sizeAndQuality = <SizeAndQuality settings={settings} onChange={onChange} device={device} />
  if (device) return <div className="space-y-4">{sizeAndQuality}</div>
  return (
    <div className="space-y-4">
      <div>
        <SegmentedChoice
          label={t('Format')}
          labelled
          name="export-format"
          options={FORMATS}
          value={settings.outputFormat}
          onChange={(outputFormat) => onChange({ outputFormat })}
        />
        {settings.outputFormat === 'AVIF' ? (
          <p className="field-hint">{t('AVIF files are smaller than JPEG.')}</p>
        ) : null}
      </div>
      {sizeAndQuality}
      {hasPairs ? (
        <OptionCards
          legend={t('Pairs of RAW and JPEG')}
          name="export-pairs"
          options={PAIRS}
          value={settings.rawHandling}
          onChange={(rawHandling) => onChange({ rawHandling })}
        />
      ) : null}
      <div>
        <SegmentedChoice
          label={t('Sharpen for the output')}
          labelled
          name="export-sharpening"
          options={SHARPENING}
          value={settings.sharpening}
          onChange={(sharpening) => onChange({ sharpening })}
        />
        <p className="field-hint">{t('“High” is for matte paper.')}</p>
      </div>
      <SegmentedChoice
        label={t('Contact sheet')}
        labelled
        name="export-sheet"
        options={SHEETS}
        value={settings.contactSheetEnabled ? settings.contactSheetFormat : ''}
        onChange={(format) =>
          onChange(
            format
              ? { contactSheetEnabled: true, contactSheetFormat: format }
              : { contactSheetEnabled: false }
          )
        }
      />
      <Field label={t('File names')}>
        {(field) => (
          <select
            {...field}
            value={ownName ? 'own' : settings.namePattern}
            onChange={(event) => {
              const chosen = event.target.value === 'own'
              setWritingPattern(chosen)
              onChange({
                namePattern: chosen ? settings.namePattern || '{name}' : event.target.value,
              })
            }}
          >
            {NAME_CHOICES.map(({ pattern, label }) => (
              <option key={pattern} value={pattern}>
                {label}
              </option>
            ))}
            <option value="own">{t('Own pattern')}</option>
          </select>
        )}
      </Field>
      {ownName ? (
        <Field
          label={t('Pattern of the names')}
          error={namePatternError(settings)}
          hint={t('Possible: {value}', {
            value: NAME_PARTS.map((part) => `{${part}}`).join(' '),
          })}
        >
          {(field) => (
            <input
              {...field}
              value={settings.namePattern}
              maxLength={120}
              autoCapitalize="off"
              spellCheck={false}
              onChange={(event) => onChange({ namePattern: event.target.value })}
            />
          )}
        </Field>
      ) : null}
      <Field label={t('Watermark')}>
        {(field) => (
          <input
            {...field}
            value={watermark.text}
            maxLength={100}
            placeholder={t('None', undefined, 'text')}
            onChange={(event) => changeMark({ text: event.target.value })}
          />
        )}
      </Field>
      {watermark.text.trim() ? (
        <>
          <Field label={t('Place of the watermark')}>
            {(field) => (
              <select
                {...field}
                value={watermark.place}
                onChange={(event) => changeMark({ place: event.target.value as WatermarkPlace })}
              >
                <option value="bottom-right">{t('Bottom right')}</option>
                <option value="bottom-left">{t('Bottom left')}</option>
                <option value="top-right">{t('Top right')}</option>
                <option value="top-left">{t('Top left')}</option>
                <option value="center">{t('Centre')}</option>
              </select>
            )}
          </Field>
          <SegmentedChoice
            label={t('Colour of the watermark')}
            labelled
            name="export-tone"
            options={TONES}
            value={watermark.tone}
            onChange={(tone) => changeMark({ tone })}
          />
          <div className="touch-panel space-y-2">
            <SliderControl
              label={t('Width of the watermark')}
              value={watermark.size}
              min={0.05}
              max={1}
              steps={19}
              initial={FULL_SIZE.watermark.size}
              format={formatPercent}
              disabled={false}
              onChange={(size) => changeMark({ size: Math.round(size * 100) / 100 })}
            />
            <SliderControl
              label={t('Opacity of the watermark')}
              value={watermark.opacity}
              min={0.1}
              max={1}
              steps={18}
              initial={FULL_SIZE.watermark.opacity}
              format={formatPercent}
              disabled={false}
              onChange={(opacity) => changeMark({ opacity: Math.round(opacity * 100) / 100 })}
            />
          </div>
        </>
      ) : null}
    </div>
  )
}
