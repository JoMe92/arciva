import type { AssetDetail } from '../../shared/api/assets'
import type { FilmData } from '../../shared/api/hub'
import { captureTime } from '../../shared/captureTime'
import { extensionOf, pictureFormat } from '../../shared/photoFiles'
import { isKind, kindLabelOf } from '../../shared/photoKinds'
import type { InspectorField, Photo } from './types'
import {
  formatBytes,
  formatDateTime,
  formatDecimal,
  formatRounded,
  formatSize,
} from '../../shared/format'
import { t } from '../../shared/i18n'

/** What the badge of a photo says. */
export const typeLabel = ({
  type,
  exported,
  displayType,
  name = '',
}: Pick<Photo, 'type' | 'exported' | 'displayType'> & { name?: string }) =>
  displayType ??
  (type === 'VIDEO'
    ? t('Video')
    : exported
      ? t('Export', undefined, 'a file')
      : type === 'JPEG'
        ? pictureFormat(name)
        : type)

type Metadata = Record<string, unknown> | null | undefined

/** `EXIF:FNumber`, `exif.f_number` and `FNumber` are the same field. */
const fieldName = (key: string) =>
  (key.split(/[:.]/).pop() ?? key).replace(/[^a-z0-9]/gi, '').toLowerCase()

function pick(metadata: Metadata, names: string[]): unknown {
  const entries = Object.entries(metadata ?? {})
  for (const name of names) {
    const hit = entries.find(
      ([key, value]) => fieldName(key) === name && value !== null && value !== ''
    )
    if (hit) return hit[1]
  }
  return null
}

function toNumber(value: unknown): number | null {
  const fraction = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/.exec(String(value ?? ''))
  const number = fraction ? Number(fraction[1]) / Number(fraction[2]) : parseFloat(String(value))
  return Number.isFinite(number) && number > 0 ? number : null
}

/** Null where the photo has no date, so that the line is left out. */
const moment = (source: string | null | undefined) =>
  source && !Number.isNaN(new Date(source).getTime()) ? formatDateTime(source) : null

/** Moved: `shared/format.ts` writes every size. Import it from there in new code. */
export { formatBytes }

function formatExposure(metadata: Metadata, film?: FilmData | null): string | null {
  const aperture = toNumber(
    film?.aperture ?? pick(metadata, ['fnumber', 'aperturevalue', 'aperture'])
  )
  const shutter = toNumber(
    film?.shutter ?? pick(metadata, ['exposuretime', 'shutterspeedvalue', 'shutterspeed'])
  )
  const iso = toNumber(
    film?.iso ?? pick(metadata, ['iso', 'isospeedratings', 'photographicsensitivity'])
  )
  const focal = toNumber(pick(metadata, ['focallength']))
  const parts = [
    aperture && `f/${formatRounded(aperture, 1)}`,
    shutter &&
      (shutter < 0.3 ? `1/${Math.round(1 / shutter)} s` : `${formatRounded(shutter, 1)} s`),
    iso && `ISO ${Math.round(iso)}`,
    focal && `${formatRounded(focal, focal < 10 ? 1 : 0)} mm`,
  ].filter(Boolean)
  // A value and its unit stay on one line.
  return parts.length ? parts.map((part) => String(part).replace(' ', '\u00a0')).join(' · ') : null
}

const asText = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() || null : null

/** Elsewhere, only RAW files and all others are told apart. */
function fileType(name: string, type: string) {
  if (type === 'VIDEO')
    return t('Video ({value})', { value: extensionOf(name).toUpperCase() || t('unknown') })
  return type === 'JPEG' ? pictureFormat(name) : type
}

function formatPlace({ latitude, longitude }: AssetDetail): string {
  if (latitude == null || longitude == null) return t('Unknown')
  const part = (value: number, [positive, negative]: string) =>
    `${formatDecimal(Math.abs(value), 4)}°\u00a0${value < 0 ? negative : positive}`
  return `${part(latitude, 'NS')}, ${part(longitude, 'EW')}`
}

/** What a photographer wants to know, followed by the data of the file. */
export function buildPhotoFacts(
  detail: AssetDetail | undefined,
  photo: {
    name: string
    type: string
    capturedAt?: string | null
    importedAt?: string | null
  },
  /** The details are on their way. The rows that are always there say so until then. */
  waiting = false
): InspectorField[] {
  const later = waiting && !detail ? '…' : null
  // Always there, or everything below would jump from photo to photo.
  const unknown = later ?? t('Unknown')
  const metadata = detail?.metadata
  // The file only knows the scanner, or the camera that took a picture of the film.
  const film = detail?.film
  const roll = [
    film?.roll && t('Roll {roll}', { roll: film.roll }),
    film?.frame != null && t('Frame {frame}', { frame: film.frame }),
  ].filter(Boolean)
  const facts: [string, string | null][] = [
    [t('Title'), detail?.title || null],
    [
      t('Capture date'),
      // Not the date in the file, which may be corrected.
      moment(detail ? captureTime(detail.taken_at) : photo.capturedAt) ?? t('Unknown'),
    ],
    [t('Place'), detail ? formatPlace(detail) : later],
    [t('Camera'), film?.camera || asText(pick(metadata, ['model', 'cameramodelname'])) || unknown],
    [
      t('Lens'),
      // A lens of the camera that scanned the film did not take the photo.
      film?.lens ||
        (film?.camera ? null : asText(pick(metadata, ['lensmodel', 'lens']))) ||
        unknown,
    ],
    [t('Exposure'), formatExposure(film?.camera ? null : metadata, film) ?? unknown],
    [t('Film'), [film?.stock, film?.format].filter(Boolean).join(' · ') || null],
    [t('Roll'), roll.join(' · ') || null],
    [t('Development'), film?.process || null],
    [t('Lab'), film?.lab || null],
    [t('Scanner'), film?.scanner || null],
    [
      t('Dimensions'),
      detail?.width && detail.height ? formatSize(detail.width, detail.height) : later,
    ],
    [t('File name'), detail?.original_filename ?? photo.name],
    [t('File type'), fileType(detail?.original_filename ?? photo.name, photo.type)],
    [t('Folder'), detail?.folders?.join(', ') || null],
    [t('Origin'), detail?.exported ? t('Export, not the original') : null],
    [
      t('From', undefined, 'source'),
      detail?.source === 'phone'
        ? [t('Phone', undefined, 'source'), isKind(detail.kind) ? kindLabelOf(detail.kind) : null]
            .filter(Boolean)
            .join(' · ')
        : detail?.source === 'unknown'
          ? t('It is not known whether this is from your phone')
          : null,
    ],
    [t('File size'), detail ? formatBytes(detail.size_bytes) : later],
    [t('Keywords'), detail?.keywords?.join(', ') || null],
    [t('Copyright'), detail?.copyright || null],
    [t('Import date'), moment(photo.importedAt)],
  ]
  return facts.flatMap(([label, value]) => (value ? [{ label, value }] : []))
}

function formatValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(formatValue).join(', ')
  if (typeof value === 'number') return formatRounded(value, 4)
  if (typeof value === 'boolean') return value ? t('Yes') : t('No')
  if (typeof value === 'object' && value) return JSON.stringify(value)
  return String(value).trim()
}

// Already part of the facts, or only of interest for programs.
const hiddenEntry = (key: string, value: unknown) =>
  (/^file:/i.test(key) && !/^file:comment$/i.test(key)) ||
  /^(exiftool:|composite:(imagesize|megapixels)$|xmp:xmptoolkit$|rawpy)/i.test(key) ||
  value === null ||
  value === '' ||
  (typeof value === 'string' && value.startsWith('(Binary data'))

export function buildMetadataRows(metadata: Metadata): InspectorField[] {
  return Object.entries(metadata ?? {})
    .filter(([key, value]) => !hiddenEntry(key, value))
    .map(([key, value]) => ({
      label: (key.split(':').pop() ?? key)
        .replace(/_/g, ' ')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/\b[a-z]/g, (char) => char.toUpperCase()),
      value: formatValue(value),
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

/** The server still prepares the photo. */
export const isInWork = (status?: string | null) =>
  ['UPLOADING', 'QUEUED', 'PROCESSING'].includes(status ?? '')

/** Nothing can be shown of the photo, although the import has ended. */
export const isBroken = ({
  status,
  metadataWarnings,
}: Partial<Pick<Photo, 'status' | 'metadataWarnings'>>) =>
  status === 'ERROR' ||
  status === 'MISSING_SOURCE' ||
  Boolean(metadataWarnings?.includes('DERIVATIVES_FAILED'))

const NOT_UPLOADED = 'NOT_UPLOADED'

/** Its import was left before the file arrived, and nobody sends it any more. */
export const isNotUploaded = ({ metadataWarnings }: Partial<Pick<Photo, 'metadataWarnings'>>) =>
  Boolean(metadataWarnings?.includes(NOT_UPLOADED))

/** What is wrong with the photo in a few words, or null. */
export const problemOf = (photo: Parameters<typeof isBroken>[0]) =>
  isBroken(photo)
    ? t('could not be processed')
    : isNotUploaded(photo)
      ? t('not uploaded')
      : photo.metadataWarnings?.includes('INCOMPLETE_FILE')
        ? t('file is incomplete')
        : null

/** Why nothing can be shown of a photo. The first one that fits is the most exact. */
const REASONS: [RegExp, string][] = [
  [/^EMPTY_FILE/, t('The file is empty. If you still have the photo, import it again.')],
  [
    /^MAC_FILE/,
    t(
      'macOS makes such files next to photos for its own notes. There is no picture in it, so you can delete it.'
    ),
  ],
  [/^NOT_A_PHOTO/, t('This file is no photo or video, although its name looks like one.')],
  [
    /^TOO_LARGE/,
    t(
      'The picture has more pixels than this server accepts. The file is not damaged. Whoever runs the server can raise the limit.'
    ),
  ],
  [
    /^NOT_UPLOADED/,
    t(
      'The import ended before this photo arrived. Import the file again to fill this place, or move it to the trash.'
    ),
  ],
  [/^MISSING_ORIGINAL/, t('The original file is missing.')],
]
const UNKNOWN_REASON = t(
  'The file could not be read. It may be damaged. If you still have the photo, import it again.'
)

export const reasonOf = (codes: string[]): string =>
  REASONS.find(([code]) => codes.some((warning) => code.test(warning)))?.[1] ?? UNKNOWN_REASON

const WARNINGS: [RegExp, string][] = [
  [
    /^INCOMPLETE_FILE/,
    t(
      'The file ends too early, so a part of the photo is missing. If you still have it on the memory card, import it again.'
    ),
  ],
  [/^RAW_/, t('The RAW file could not be read completely, so the preview may be missing.')],
]

/** Only problems that a user can notice; a missing date is visible as such. */
export function describeWarnings(codes: string[], broken = false): string[] {
  const has = (code: RegExp) => codes.some((warning) => code.test(warning))
  return [
    ...(broken || codes.includes(NOT_UPLOADED) ? [reasonOf(codes)] : []),
    ...WARNINGS.filter(([code]) => has(code)).map(([, text]) => text),
  ]
}
