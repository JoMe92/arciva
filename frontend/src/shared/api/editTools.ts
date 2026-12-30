import type { Repair } from '../../features/workspace/layers/types'
import { decodePng, encodePng } from '../png'
import { requireBase } from './base'
import { errorFrom, request } from './request'
import { send } from './send'

/** Fractions of the upright photo. */
export type ObjectPoint = { x: number; y: number; keep: boolean }

/** Three answers, from a part of the object to the whole. */
export type FoundObject = {
  /** How good the model thinks its answers are. */
  scores: number[]
  /** `MASK_SIDE` × `MASK_SIDE` values for the whole photo, with the edge at 127.5. */
  masks: Uint8Array[]
}
export const MASK_SIDE = 256

/** A model for the browser. The server loads it from the internet the first time. */
export const editModelUrl = (name: string) => requireBase(`/v1/edit-models/${name}`)

/** For devices that cannot find objects on their own. */
export async function findObjectOnServer(
  assetId: string,
  points: ObjectPoint[],
  signal?: AbortSignal
): Promise<FoundObject> {
  const found = await request<{ scores: number[]; masks: string[] }>(
    `/v1/assets/${assetId}/objects`,
    { method: 'POST', body: JSON.stringify({ points }), signal }
  )
  const bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
  return { scores: found.scores, masks: found.masks.map(bytes) }
}

/** The server looks at the photo already. Without it, the first object takes much longer. */
export const prepareObjectsOnServer = (assetId: string, signal: AbortSignal): Promise<void> =>
  request(`/v1/assets/${assetId}/objects/prepare`, { method: 'POST', signal })

/** Fills the transparent places of an RGBA image, for devices that cannot do it. */
export async function fillOnServer(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  signal?: AbortSignal
): Promise<Uint8Array> {
  const res = await send(requireBase('/v1/edit-tools/fill'), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'image/png' },
    body: await encodePng(pixels, width, height),
    signal,
  })
  if (!res.ok) throw await errorFrom(res)
  return (await decodePng(await res.arrayBuffer())).data
}

/** A spot of dust, with what covers it. */
export type FoundDust = { confidence: number; repair: Repair }

/** The dust on the sensor that is seen in a photo, the most certain spots first. */
export async function findDust(assetId: string, signal?: AbortSignal): Promise<FoundDust[]> {
  const found = await request<{ spots: FoundDust[] }>(`/v1/assets/${assetId}/dust`, {
    method: 'POST',
    signal,
  })
  return found.spots
}

export type PortraitPart = {
  kind: 'face' | 'eyes' | 'brows' | 'lips' | 'hair' | 'clothing'
  /** A base64 grayscale PNG in the upright photo's coordinates. */
  png: string
}
export type PortraitPerson = {
  /** Face bounds in fractions of the photo, for the close-up. */
  box: [number, number, number, number]
  parts: PortraitPart[]
}

/** Suggestions only. The photographer decides which ones to keep as edit images. */
export async function findPortraits(
  assetId: string,
  signal?: AbortSignal
): Promise<PortraitPerson[]> {
  const found = await request<{ people: PortraitPerson[] }>(
    `/v1/assets/${assetId}/portrait-masks`,
    { method: 'POST', signal }
  )
  return found.people
}
