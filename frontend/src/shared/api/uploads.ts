import { sendsInParts } from '../native'
import { requireBase } from './base'
import { errorFrom, request } from './request'
import { send } from './send'
import { fromServer, t } from '../i18n'
import { placeOf } from '../windowFolder'

export type InitUploadPayload = {
  filename: string
  sizeBytes: number
  mimeType: string
  /** Where the file was, from the folder that was chosen. */
  folder?: string
  /** SHA-256 of the file, so that it is not sent if it is already there. */
  sha256?: string
}

export type InitUploadResponse = {
  assetId: string
  uploadToken: string
  maxBytes: number
  /** The account has this file. It is only completed, not sent. */
  known: boolean
}

type InitAnswer = {
  asset_id: string
  upload_token: string
  max_bytes: number
  known?: boolean
}

export type PutUploadResponse = {
  ok: boolean
  bytes: number
  /** Only if the upload is finished with it, see `CompleteUploadResponse`. */
  status?: string
  /** The photo that has the file already, if the upload was merged into it. */
  assetId?: string
}

/** Either an upload to go on with, a photo that is already there, or why it cannot be sent. */
export type BegunUpload = {
  upload?: InitUploadResponse
  existingId?: string
  error?: string
  /** Of the error: 413 if the file is too large, 507 if there is no space left for it. */
  status?: number
}

export type CompleteUploadResponse = {
  status: string
  assetId?: string
}

const fromAnswer = (data: InitAnswer): InitUploadResponse => ({
  assetId: data.asset_id,
  uploadToken: data.upload_token,
  maxBytes: data.max_bytes,
  known: data.known ?? false,
})

/** Announces up to 50 files at once. The answer has the same order. */
export async function beginUploads(
  files: InitUploadPayload[],
  projectId?: string
): Promise<BegunUpload[]> {
  type Answer = {
    upload?: InitAnswer | null
    existing_id?: string | null
    error?: string | null
    status?: number | null
  }
  const { files: begun } = await request<{ files: Answer[] }>('/v1/uploads/begin', {
    method: 'POST',
    body: JSON.stringify({
      project_id: projectId,
      files: files.map(({ filename, sizeBytes, mimeType, folder, sha256 }) => ({
        filename,
        size_bytes: sizeBytes,
        mime: mimeType,
        folder,
        sha256,
      })),
    }),
  })
  return begun.map(({ upload, existing_id, error, status }) => ({
    upload: upload ? fromAnswer(upload) : undefined,
    existingId: existing_id ?? undefined,
    error: error ? fromServer(error) : undefined,
    status: status ?? undefined,
  }))
}

export async function initUpload(
  projectId: string,
  payload: InitUploadPayload
): Promise<InitUploadResponse> {
  const res = await send(requireBase(`/v1/projects/${projectId}/uploads/init`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      filename: payload.filename,
      size_bytes: payload.sizeBytes,
      mime: payload.mimeType,
      folder: payload.folder,
      sha256: payload.sha256,
    }),
  })

  if (!res.ok) throw await errorFrom(res)

  return fromAnswer((await res.json()) as InitAnswer)
}

export async function initDirectUpload(payload: InitUploadPayload): Promise<InitUploadResponse> {
  const res = await send(requireBase(`/v1/uploads/init`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      filename: payload.filename,
      size_bytes: payload.sizeBytes,
      mime: payload.mimeType,
      folder: payload.folder,
      sha256: payload.sha256,
    }),
  })

  if (!res.ok) throw await errorFrom(res)

  return fromAnswer((await res.json()) as InitAnswer)
}

/** The page is being closed, so nobody sends these files any more. */
export const leaveUploads = (assetIds: string[]) =>
  request<void>('/v1/uploads/left', {
    method: 'POST',
    body: JSON.stringify({ asset_ids: assetIds }),
    keepalive: true,
  })

/** How many bytes the server has of a file whose upload broke off. */
export async function receivedBytes(assetId: string, token: string): Promise<number> {
  const res = await send(requireBase(`/v1/uploads/${assetId}`), {
    headers: { 'X-Upload-Token': token },
    credentials: 'include',
    cache: 'no-store',
  })
  if (!res.ok) throw await errorFrom(res)
  return ((await res.json()) as { received: number }).received
}

const PART_BYTES = 8 * 1024 * 1024

/**
 * Sends a file, or with an offset only the rest of it. With `finish`, the server begins to
 * process it at once, and `completeUpload` is not needed.
 */
export async function putUpload(
  assetId: string,
  file: Blob,
  token: string,
  onProgress?: (sent: number) => void,
  offset = 0,
  finish = false,
  signal?: AbortSignal
): Promise<PutUploadResponse> {
  const place = placeOf(file)
  if (place) return takeFromWindow(assetId, file.size, place, token, onProgress, offset, finish)
  if (!sendsInParts())
    return putPart(assetId, file, token, onProgress, offset, finish, offset > 0, signal)
  let start = offset
  for (; start + PART_BYTES < file.size; start += PART_BYTES) {
    // Never without an offset: that would announce the whole file.
    await putPart(
      assetId,
      file.slice(0, start + PART_BYTES),
      token,
      onProgress,
      start,
      false,
      true,
      signal
    )
    onProgress?.(start + PART_BYTES)
  }
  return putPart(assetId, file, token, onProgress, start, finish, true, signal)
}

/** Small enough to see how far a video is, and that a pause does not take long. */
const COPIED_BYTES = 64 * 1024 * 1024

/** The server on this computer takes the file from the folder itself. */
async function takeFromWindow(
  assetId: string,
  size: number,
  place: { folder: string; path: string },
  token: string,
  onProgress: ((sent: number) => void) | undefined,
  offset: number,
  finish: boolean
): Promise<PutUploadResponse> {
  for (let start = offset; ; start += COPIED_BYTES) {
    const last = start + COPIED_BYTES >= size
    const { asset_id, ...answer } = await request<PutUploadResponse & { asset_id?: string }>(
      `/v1/uploads/${assetId}/from-window`,
      {
        method: 'POST',
        headers: { 'X-Upload-Token': token },
        body: JSON.stringify({
          ...place,
          offset: start,
          // The rest without a limit, so that the server sees a file that has grown.
          length: last ? undefined : COPIED_BYTES,
          finish: finish && last,
        }),
      }
    )
    onProgress?.(answer.bytes)
    if (last) return { ...answer, assetId: asset_id }
  }
}

function putPart(
  assetId: string,
  file: Blob,
  token: string,
  onProgress: ((sent: number) => void) | undefined,
  offset: number,
  finish: boolean,
  isPart: boolean,
  signal?: AbortSignal
): Promise<PutUploadResponse> {
  if (signal?.aborted) return Promise.reject(new DOMException(t('Cancelled'), 'AbortError'))
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', requireBase(`/v1/uploads/${assetId}`))
    xhr.withCredentials = true
    xhr.setRequestHeader('X-Upload-Token', token)
    if (isPart) xhr.setRequestHeader('Upload-Offset', String(offset))
    if (finish) xhr.setRequestHeader('Upload-Finish', 'true')

    xhr.upload.onprogress = (event) => onProgress?.(offset + event.loaded)

    xhr.onerror = () => {
      reject(new Error(t('Network error while uploading file')))
    }
    const stop = () => xhr.abort()
    signal?.addEventListener('abort', stop)
    xhr.onloadend = () => signal?.removeEventListener('abort', stop)
    xhr.onabort = () => reject(new DOMException(t('Cancelled'), 'AbortError'))

    xhr.onload = async () => {
      const status = xhr.status
      if (status < 200 || status >= 300) {
        reject(await errorFrom(new Response(xhr.responseText, { status })))
        return
      }

      try {
        const payload = JSON.parse(xhr.responseText || '{}')
        resolve({
          ok: Boolean(payload.ok),
          bytes: Number(payload.bytes) || file.size,
          status: payload.status,
          assetId: payload.asset_id,
        })
      } catch {
        resolve({ ok: true, bytes: file.size })
      }
    }

    xhr.send(offset ? file.slice(offset) : file)
  })
}

export async function completeUpload(
  assetId: string,
  token: string
): Promise<CompleteUploadResponse> {
  const res = await send(requireBase('/v1/uploads/complete'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Upload-Token': token,
    },
    credentials: 'include',
    body: JSON.stringify({ asset_id: assetId }),
  })

  if (!res.ok) throw await errorFrom(res)

  const data = (await res.json()) as { status: string; asset_id?: string }
  return { status: data.status, assetId: data.asset_id }
}
