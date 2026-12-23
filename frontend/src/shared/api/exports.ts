import { requireBase } from './base'
import { errorFrom } from './request'

export type ExportFileFormat = 'JPEG' | 'TIFF' | 'PNG'
export type RawHandlingStrategy = 'raw' | 'developed'
export type ExportSizeMode = 'original' | 'resize'
export type ContactSheetFormat = 'JPEG' | 'TIFF' | 'PDF'

export type ExportPhotosPayload = {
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
}

export type ExportProgressSnapshot = {
  completed: number
  total: number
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
}

const EXPORT_JOBS_ENDPOINT = '/v1/export-jobs'
const FIRST_POLL_MS = 150
const MAX_POLL_MS = 1200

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
    },
  }

  const createRes = await fetch(requireBase(EXPORT_JOBS_ENDPOINT), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
    signal: options.signal,
  })
  if (!createRes.ok) throw await errorFrom(createRes)
  let job: ExportJobRecord = await createRes.json()
  const normalizedTotal = job.total_photos ?? totalPhotos
  options.onProgress?.({ completed: job.exported_files ?? 0, total: normalizedTotal })

  job = await waitForJobCompletion(job.id, normalizedTotal, options)
  if (!job.download_url) throw new Error(job.error_message ?? 'The exported file is gone.')
  return { url: requireBase(job.download_url), filename: job.artifact_filename ?? 'photos.zip' }
}

/** Exports each photo on its own, for devices that can do little with an archive. */
export async function exportAsImages(
  payload: ExportPhotosPayload,
  options: ExportPhotosOptions = {}
): Promise<File[]> {
  const { photoIds } = payload
  const images: File[] = []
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
      const { url, filename } = await exportSelectedPhotos(
        { ...payload, photoIds: [photoIds[index]] },
        { signal: stop.signal }
      )
      const res = await fetch(url, { credentials: 'include', signal: stop.signal })
      if (!res.ok) throw await errorFrom(res)
      const blob = await res.blob()
      images[index] = new File([blob], filename, { type: blob.type })
      completed += 1
      if (!stop.signal.aborted) options.onProgress?.({ completed, total: photoIds.length })
    }
    if (options.signal?.aborted) throw createAbortError()
  }
  try {
    // The server renders one photo of each export; two at once use its processor best.
    await Promise.all([work(), work()])
  } finally {
    // After a failure, the other photo is of no use.
    abort()
    options.signal?.removeEventListener('abort', abort)
  }
  return images
}

async function waitForJobCompletion(
  jobId: string,
  total: number,
  options: ExportPhotosOptions
): Promise<ExportJobRecord> {
  try {
    return await pollJob(jobId, total, options)
  } catch (error) {
    if (options.signal?.aborted) {
      // Without waiting: nobody is interested in the answer.
      fetch(requireBase(`${EXPORT_JOBS_ENDPOINT}/${jobId}:cancel`), {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
      }).catch(() => {})
    }
    throw error
  }
}

async function pollJob(
  jobId: string,
  total: number,
  options: ExportPhotosOptions
): Promise<ExportJobRecord> {
  let job = await fetchJob(jobId, options.signal)
  options.onProgress?.({ completed: job.exported_files ?? 0, total })
  let wait = FIRST_POLL_MS
  while (job.status === 'queued' || job.status === 'running') {
    await delay(wait, options.signal)
    wait = Math.min(wait * 1.5, MAX_POLL_MS)
    job = await fetchJob(jobId, options.signal)
    options.onProgress?.({ completed: job.exported_files ?? 0, total })
  }
  if (job.status !== 'completed') {
    throw new Error(job.error_message ?? 'Export failed.')
  }
  return job
}

async function fetchJob(jobId: string, signal?: AbortSignal): Promise<ExportJobRecord> {
  const res = await fetch(requireBase(`${EXPORT_JOBS_ENDPOINT}/${jobId}`), {
    credentials: 'include',
    signal,
  })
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
    return new DOMException('Export aborted', 'AbortError')
  }
  const error = new Error('Export aborted')
  ;(error as Error & { name?: string }).name = 'AbortError'
  return error
}
