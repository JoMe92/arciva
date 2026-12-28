import { mayCost, withPermission } from '../mobileData'
import { sizeOfFile } from './files'
import { requireBase } from './base'
import { errorFrom } from './request'
import { send } from './send'
import { fromServer, t } from '../i18n'

export type ExportFileFormat = 'JPEG' | 'TIFF' | 'PNG' | 'AVIF'
export type RawHandlingStrategy = 'raw' | 'developed'
export type ExportSizeMode = 'original' | 'resize'
export type ContactSheetFormat = 'JPEG' | 'TIFF' | 'PDF'

export type ExportSharpening = 'none' | 'low' | 'standard' | 'high'
export type WatermarkPlace = 'top-left' | 'top-right' | 'center' | 'bottom-left' | 'bottom-right'

export type ExportWatermark = {
  /** Without a text, there is no watermark. */
  text: string
  place: WatermarkPlace
  /** Width as a part of the photo. */
  size: number
  opacity: number
  tone: 'light' | 'dark'
}

/** What happens to the files besides their format and size. */
export type ExportFinish = {
  /** Like "{date}-{number}". Empty for the names of the originals. */
  namePattern: string
  sharpening: ExportSharpening
  watermark: ExportWatermark
  /** Largest JPEG in KB, or null for any size. */
  maxFileKb: number | null
}

export type PrintPaper = 'A3' | 'A4' | 'A5' | 'letter' | '10x15' | '13x18'

/** Pages with photos. Lengths are in millimetres. */
export type PrintLayout = {
  paper: PrintPaper
  landscape: boolean
  perPage: 1 | 2 | 4 | 6 | 9 | 12 | 20
  margin: number
  gap: number
  /** The place is filled and the photo cut off. */
  fill: boolean
  /** Photos are turned if they use their place better that way. */
  turn: boolean
  caption: 'none' | 'name' | 'title'
}

export type ExportPhotosPayload = ExportFinish & {
  /** Null for photos of the library. */
  projectId: string | null
  photoIds: string[]
  outputFormat: ExportFileFormat
  rawHandling: RawHandlingStrategy
  sizeMode: ExportSizeMode
  longEdge: number
  jpegQuality: number
  contactSheetEnabled: boolean
  contactSheetFormat: ContactSheetFormat
  includeLocation: boolean
  /** Without them, photos are exported as they were taken. */
  includeEdits: boolean
  /** The number of the first photo in the file names. */
  firstNumber?: number
  /** One PDF with these pages, instead of the photos. */
  printPages?: PrintLayout
  /** Into a folder of the storage at home, and not to this device. */
  toHome?: boolean
}

export type ExportProgressSnapshot = {
  completed: number
  total: number
  /** Of the whole work, also of what comes after the photos. */
  percent?: number
}

export type ExportJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'

/** A file on the server, which the browser can save without loading it first. */
export type ExportedFile = {
  url: string
  filename: string
}

export type ExportPhotosOptions = {
  signal?: AbortSignal
  onProgress?: (snapshot: ExportProgressSnapshot) => void
  /** Names of photos that could not be read. The others are exported. */
  onSkipped?: (names: string[]) => void
}

/** Nothing was exported, because none of the photos could be read. */
class UnreadableError extends Error {
  constructor(
    message: string,
    readonly names: string[]
  ) {
    super(message)
  }
}

type ExportJobRecord = {
  id: string
  project_id: string | null
  status: ExportJobStatus
  progress: number
  total_photos: number
  exported_files: number
  download_url?: string | null
  artifact_filename?: string | null
  error_message?: string | null
  skipped?: string[]
}

const EXPORT_JOBS_ENDPOINT = '/v1/export-jobs'
/** The server answers when something has changed. This limits how often that is shown. */
const PAUSE_MS = 200

const printBody = ({ perPage, ...layout }: PrintLayout) => ({ ...layout, per_page: perPage })

export const fetchExportedFile = async (file: ExportedFile, signal?: AbortSignal): Promise<File> =>
  (await fetchExportedFiles([file], signal))[0]

/** Fetches all files of one export. If they cost mobile data, there is one question for all. */
export async function fetchExportedFiles(
  files: readonly ExportedFile[],
  signal?: AbortSignal
): Promise<File[]> {
  const urls = files.map(({ url }) => url)
  const sizes = mayCost() ? await Promise.all(urls.map(sizeOfFile)) : []
  const bytes = sizes.reduce((sum, size) => (sum === null || size === null ? null : sum + size), 0)
  const fetchAll = async () => {
    const fetched: File[] = []
    for (const { url, filename } of files) {
      const res = await send(url, { credentials: 'include', signal })
      if (!res.ok) throw await errorFrom(res)
      const blob = await res.blob()
      fetched.push(new File([blob], filename, { type: blob.type }))
    }
    return fetched
  }
  return withPermission(bytes, urls, fetchAll, signal)
}

export async function exportSelectedPhotos(
  payload: ExportPhotosPayload,
  options: ExportPhotosOptions = {}
): Promise<ExportedFile> {
  const totalPhotos = Math.max(payload.photoIds.length, 1)
  options.onProgress?.({ completed: 0, total: totalPhotos })

  const body = {
    project_id: payload.projectId,
    photo_ids: payload.photoIds,
    settings: {
      output_format: payload.outputFormat,
      raw_handling: payload.rawHandling,
      size_mode: payload.sizeMode,
      long_edge: payload.sizeMode === 'resize' ? payload.longEdge : undefined,
      jpeg_quality: payload.jpegQuality,
      contact_sheet_enabled: payload.contactSheetEnabled,
      contact_sheet_format: payload.contactSheetFormat,
      include_location: payload.includeLocation,
      include_edits: payload.includeEdits,
      name_pattern: payload.namePattern.trim() || undefined,
      first_number: payload.firstNumber,
      sharpening: payload.sharpening,
      watermark: payload.watermark.text.trim() ? payload.watermark : undefined,
      max_file_kb: payload.outputFormat === 'JPEG' ? (payload.maxFileKb ?? undefined) : undefined,
      print_pages: payload.printPages && printBody(payload.printPages),
      to_home: payload.toHome || undefined,
    },
  }

  const createRes = await send(requireBase(EXPORT_JOBS_ENDPOINT), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
    signal: options.signal,
  })
  if (!createRes.ok) throw await errorFrom(createRes)
  return finishedFile(await createRes.json(), totalPhotos, options)
}

/** Waits for an export that something else has started. */
export async function followExport(
  id: string,
  options: ExportPhotosOptions = {}
): Promise<ExportedFile> {
  const res = await send(requireBase(`${EXPORT_JOBS_ENDPOINT}/${id}`), {
    credentials: 'include',
    signal: options.signal,
  })
  if (!res.ok) throw await errorFrom(res)
  return finishedFile(await res.json(), 1, options)
}

async function finishedFile(
  created: ExportJobRecord,
  totalPhotos: number,
  options: ExportPhotosOptions
): Promise<ExportedFile> {
  const total = created.total_photos ?? totalPhotos
  options.onProgress?.({ completed: created.exported_files ?? 0, total })
  const job = await waitForJobCompletion(created, total, options)
  if (!job.download_url)
    throw new Error(
      job.error_message ? fromServer(job.error_message) : t('The exported file is gone.')
    )
  if (job.skipped?.length) options.onSkipped?.(job.skipped)
  return { url: requireBase(job.download_url), filename: job.artifact_filename ?? 'photos.zip' }
}

/** Exports each photo on its own, for devices that can do little with an archive. */
export async function exportAsImages(
  payload: ExportPhotosPayload,
  options: ExportPhotosOptions = {}
): Promise<File[]> {
  const { photoIds } = payload
  const images: File[] = []
  /** Files that cost mobile data. With all of them, the question knows the whole size. */
  const waiting = new Map<number, ExportedFile>()
  const skipped: string[] = []
  let unreadable: UnreadableError | null = null
  const stop = new AbortController()
  const abort = () => stop.abort()
  if (options.signal?.aborted) abort()
  options.signal?.addEventListener('abort', abort)
  let next = 0
  let completed = 0
  options.onProgress?.({ completed, total: photoIds.length })
  const work = async () => {
    while (next < photoIds.length && !stop.signal.aborted) {
      const index = next++
      try {
        const exported = await exportSelectedPhotos(
          { ...payload, photoIds: [photoIds[index]], firstNumber: index + 1 },
          { signal: stop.signal }
        )
        if (mayCost()) waiting.set(index, exported)
        else images[index] = await fetchExportedFile(exported, stop.signal)
      } catch (error) {
        if (!(error instanceof UnreadableError)) throw error
        unreadable = error
        skipped.push(...error.names)
      }
      completed += 1
      if (!stop.signal.aborted) options.onProgress?.({ completed, total: photoIds.length })
    }
    if (options.signal?.aborted) throw createAbortError()
  }
  try {
    // The server renders one photo of each export; two at once use its processor best.
    await Promise.all([work(), work()])
    if (waiting.size) {
      const fetched = await fetchExportedFiles([...waiting.values()], stop.signal)
      ;[...waiting.keys()].forEach((index, at) => (images[index] = fetched[at]))
    }
  } finally {
    // After a failure, the other photo is of no use.
    abort()
    options.signal?.removeEventListener('abort', abort)
  }
  // Without the gaps of skipped photos.
  const files = images.filter(Boolean)
  if (!files.length && unreadable) throw unreadable
  if (skipped.length) options.onSkipped?.(skipped)
  return withOwnNames(files)
}

/** Photos of different cameras may have the same name, and one would replace the other. */
function withOwnNames(files: File[]): File[] {
  const used = new Set<string>()
  return files.map((file) => {
    const dot = file.name.lastIndexOf('.')
    let name = file.name
    for (let number = 1; used.has(name.toLowerCase()); number += 1) {
      name = `${file.name.slice(0, dot)}-${number}${file.name.slice(dot)}`
    }
    used.add(name.toLowerCase())
    return name === file.name ? file : new File([file], name, { type: file.type })
  })
}

async function waitForJobCompletion(
  created: ExportJobRecord,
  total: number,
  options: ExportPhotosOptions
): Promise<ExportJobRecord> {
  try {
    return await followJob(created, total, options)
  } catch (error) {
    if (options.signal?.aborted) {
      // Without waiting: nobody is interested in the answer.
      send(requireBase(`${EXPORT_JOBS_ENDPOINT}/${created.id}:cancel`), {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
      }).catch(() => {})
    }
    throw error
  }
}

async function followJob(
  created: ExportJobRecord,
  total: number,
  options: ExportPhotosOptions
): Promise<ExportJobRecord> {
  let job = created
  while (job.status === 'queued' || job.status === 'running') {
    // The first answer without a pause: a single photo is finished by then.
    if (job !== created) await delay(PAUSE_MS, options.signal)
    job = await nextState(job, options.signal)
    options.onProgress?.({ completed: job.exported_files ?? 0, total, percent: job.progress })
  }
  if (job.status !== 'completed') {
    const message = job.error_message ? fromServer(job.error_message) : t('Export failed.')
    if (job.skipped?.length) throw new UnreadableError(message, job.skipped)
    throw new Error(message)
  }
  return job
}

/** Waits on the server until another photo or the whole export is finished. */
async function nextState(job: ExportJobRecord, signal?: AbortSignal): Promise<ExportJobRecord> {
  const known = job.exported_files ?? 0
  const res = await send(
    requireBase(
      `${EXPORT_JOBS_ENDPOINT}/${job.id}?known_files=${known}&known_progress=${job.progress ?? 0}`
    ),
    {
      credentials: 'include',
      signal,
    }
  )
  if (!res.ok) {
    throw await errorFrom(res)
  }
  return (await res.json()) as ExportJobRecord
}

function delay(ms: number, signal?: AbortSignal) {
  if (signal?.aborted) {
    return Promise.reject(createAbortError())
  }
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(createAbortError())
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function createAbortError(): Error {
  if (typeof DOMException === 'function') {
    return new DOMException(t('Export aborted'), 'AbortError')
  }
  const error = new Error(t('Export aborted'))
  ;(error as Error & { name?: string }).name = 'AbortError'
  return error
}
