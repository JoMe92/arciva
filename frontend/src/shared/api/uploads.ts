import { sendsInParts } from '../native'
import { requireBase } from './base'
import { errorFrom } from './request'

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
}

export type CompleteUploadResponse = {
  status: string
  assetId?: string
}

export async function initUpload(
  projectId: string,
  payload: InitUploadPayload
): Promise<InitUploadResponse> {
  const res = await fetch(requireBase(`/v1/projects/${projectId}/uploads/init`), {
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

  const data = (await res.json()) as InitAnswer
  return {
    assetId: data.asset_id,
    uploadToken: data.upload_token,
    maxBytes: data.max_bytes,
    known: data.known ?? false,
  }
}

export async function initDirectUpload(payload: InitUploadPayload): Promise<InitUploadResponse> {
  const res = await fetch(requireBase(`/v1/uploads/init`), {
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

  const data = (await res.json()) as InitAnswer
  return {
    assetId: data.asset_id,
    uploadToken: data.upload_token,
    maxBytes: data.max_bytes,
    known: data.known ?? false,
  }
}

/** How many bytes the server has of a file whose upload broke off. */
export async function receivedBytes(assetId: string, token: string): Promise<number> {
  const res = await fetch(requireBase(`/v1/uploads/${assetId}`), {
    headers: { 'X-Upload-Token': token },
    credentials: 'include',
    cache: 'no-store',
  })
  if (!res.ok) throw await errorFrom(res)
  return ((await res.json()) as { received: number }).received
}

const PART_BYTES = 8 * 1024 * 1024

/** Sends a file, or with an offset only the rest of it. */
export async function putUpload(
  assetId: string,
  file: Blob,
  token: string,
  onProgress?: (sent: number) => void,
  offset = 0
): Promise<PutUploadResponse> {
  if (!sendsInParts()) return putPart(assetId, file, token, onProgress, offset)
  let start = offset
  for (; start + PART_BYTES < file.size; start += PART_BYTES) {
    // Never without an offset: that would announce the whole file.
    await putPart(assetId, file.slice(0, start + PART_BYTES), token, onProgress, start, true)
    onProgress?.(start + PART_BYTES)
  }
  return putPart(assetId, file, token, onProgress, start, true)
}

function putPart(
  assetId: string,
  file: Blob,
  token: string,
  onProgress: ((sent: number) => void) | undefined,
  offset: number,
  isPart = offset > 0
): Promise<PutUploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', requireBase(`/v1/uploads/${assetId}`))
    xhr.withCredentials = true
    xhr.setRequestHeader('X-Upload-Token', token)
    if (isPart) xhr.setRequestHeader('Upload-Offset', String(offset))

    xhr.upload.onprogress = (event) => onProgress?.(offset + event.loaded)

    xhr.onerror = () => {
      reject(new Error('Network error while uploading file'))
    }

    xhr.onload = async () => {
      const status = xhr.status
      if (status < 200 || status >= 300) {
        reject(await errorFrom(new Response(xhr.responseText, { status })))
        return
      }

      try {
        const payload = JSON.parse(xhr.responseText || '{}')
        resolve({ ok: Boolean(payload.ok), bytes: Number(payload.bytes) || file.size })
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
  const res = await fetch(requireBase('/v1/uploads/complete'), {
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
