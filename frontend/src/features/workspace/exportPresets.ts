import { useCallback, useState } from 'react'
import type {
  ContactSheetFormat,
  ExportFileFormat,
  ExportFinish,
  RawHandlingStrategy,
  ExportSizeMode,
} from '../../shared/api/exports'
import { t } from '../../shared/i18n'

const STORAGE_KEY = 'workspace-export-presets'
const LAST_KEY = 'workspace-export-last'
const DEVICE_KEY = 'workspace-export-last-device'

export type ExportSettingsSnapshot = ExportFinish & {
  outputFormat: ExportFileFormat
  rawHandling: RawHandlingStrategy
  sizeMode: ExportSizeMode
  longEdge: number
  jpegQuality: number
  contactSheetEnabled: boolean
  contactSheetFormat: ContactSheetFormat
  includeLocation: boolean
}

export type ExportPreset = {
  id: string
  name: string
  settings: ExportSettingsSnapshot
}

/** Only these values reach the JPEG renderer on the phone. */
export function deviceSettings({ sizeMode, longEdge, jpegQuality }: ExportSettingsSnapshot) {
  return { sizeMode, longEdge, jpegQuality }
}

export type DeviceExportSettings = ReturnType<typeof deviceSettings>

export const FULL_SIZE: ExportSettingsSnapshot = {
  outputFormat: 'JPEG',
  rawHandling: 'developed',
  sizeMode: 'original',
  longEdge: 2048,
  jpegQuality: 90,
  contactSheetEnabled: false,
  contactSheetFormat: 'PDF',
  includeLocation: false,
  namePattern: '',
  sharpening: 'none',
  watermark: { text: '', place: 'bottom-right', size: 0.25, opacity: 0.6, tone: 'light' },
  maxFileKb: null,
}

export const EXPORT_PURPOSES: (ExportPreset & { hint: string })[] = [
  {
    id: 'share',
    name: t('To share'),
    hint: t('JPEG, up to 2048 px. Small and quick to send.'),
    settings: { ...FULL_SIZE, sizeMode: 'resize', jpegQuality: 80 },
  },
  {
    id: 'full',
    name: t('Full size'),
    hint: t('JPEG with all pixels. For printing and keeping.'),
    settings: FULL_SIZE,
  },
  {
    id: 'edit',
    name: t('To edit further'),
    hint: t('TIFF without loss. Large files for other programs.'),
    settings: { ...FULL_SIZE, outputFormat: 'TIFF' },
  },
]

/** JPEG and AVIF lose something, how much is up to the user. */
export const hasQuality = (settings: ExportSettingsSnapshot) =>
  settings.outputFormat === 'JPEG' ||
  settings.outputFormat === 'AVIF' ||
  (settings.contactSheetEnabled && settings.contactSheetFormat === 'JPEG')

/** Settings that make a difference for the exported files, apart from the location. */
const effective = (settings: ExportSettingsSnapshot) => {
  const sheet = settings.contactSheetEnabled ? settings.contactSheetFormat : null
  return JSON.stringify([
    settings.outputFormat,
    settings.rawHandling,
    settings.sizeMode === 'resize' ? settings.longEdge : null,
    hasQuality(settings) ? settings.jpegQuality : null,
    sheet,
    settings.namePattern.trim(),
    settings.sharpening,
    settings.watermark.text.trim() ? settings.watermark : null,
    settings.outputFormat === 'JPEG' ? settings.maxFileKb : null,
  ])
}

/** A preset must work in full. Location normally does not count towards a match. */
export function worksOnDevice({ settings }: ExportPreset) {
  return (
    !settings.includeLocation &&
    effective(settings) === effective({ ...FULL_SIZE, ...deviceSettings(settings) })
  )
}

/** Match only the purposes and presets offered in the dialog. */
export function findPreset(choices: ExportPreset[], settings: ExportSettingsSnapshot) {
  const wanted = effective(settings)
  return choices.find((item) => effective(item.settings) === wanted)
}

export function lastExportSettings(device = false): ExportSettingsSnapshot {
  try {
    const local = device ? window.localStorage.getItem(DEVICE_KEY) : null
    const last = JSON.parse(local ?? window.localStorage.getItem(LAST_KEY) ?? 'null')
    // Where a photo was taken is decided anew for each export.
    const settings = { ...FULL_SIZE, ...last, includeLocation: false }
    return device ? { ...FULL_SIZE, ...deviceSettings(settings) } : settings
  } catch {
    return FULL_SIZE
  }
}

export function rememberExportSettings(settings: ExportSettingsSnapshot, device = false) {
  try {
    if (device) window.localStorage.setItem(DEVICE_KEY, JSON.stringify(deviceSettings(settings)))
    else window.localStorage.setItem(LAST_KEY, JSON.stringify(settings))
  } catch {
    // The next export starts with the full size again.
  }
}

function readPresetsFromStorage(): ExportPreset[] {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return []
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return (
      parsed
        .filter((item): item is ExportPreset => {
          return (
            typeof item?.id === 'string' &&
            typeof item?.name === 'string' &&
            typeof item?.settings === 'object'
          )
        })
        // Those of earlier versions have fewer settings.
        .map((item) => ({ ...item, settings: { ...FULL_SIZE, ...item.settings } }))
    )
  } catch {
    return []
  }
}

function persistPresets(presets: ExportPreset[]) {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(presets))
  } catch {
    // Ignore persistence errors. Presets will stay in memory for this session.
  }
}

function makePresetId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `preset-${Date.now()}-${Math.round(Math.random() * 10_000)}`
}

export function useExportPresets() {
  const [presets, setPresets] = useState<ExportPreset[]>(() => readPresetsFromStorage())

  const addPreset = useCallback((name: string, snapshot: ExportSettingsSnapshot) => {
    const trimmed = name.trim()
    if (!trimmed) {
      throw new Error(t('Preset name required'))
    }
    const preset: ExportPreset = {
      id: makePresetId(),
      name: trimmed,
      settings: snapshot,
    }
    setPresets((prev) => {
      const canonical = prev.some((item) => item.name === preset.name)
        ? prev.map((item) => (item.name === preset.name ? { ...preset, id: item.id } : item))
        : [...prev, preset]
      persistPresets(canonical)
      return canonical
    })
    return preset
  }, [])

  const removePreset = useCallback((id: string) => {
    setPresets((prev) => {
      const next = prev.filter((item) => item.id !== id)
      persistPresets(next)
      return next
    })
  }, [])

  return { presets, addPreset, removePreset }
}
