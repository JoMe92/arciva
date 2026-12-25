import { requireBase } from './base'
import type { ImageHubAsset } from './hub'
import { request } from './request'

/** What the models on the server look for, and how far they are. */
export type RecognitionState = {
  things: boolean
  people: boolean
  /** Why the photos wait. */
  problem: string | null
  /** Photos nobody asked about yet. */
  new: number
  waiting: number
  done: number
  failed: number
}

export type ThingKind = 'person' | 'animal' | 'thing'
/** Without a name, it is a group of faces nobody has named yet. */
export type SubjectRef = { id: string; name: string | null }
/** Left, top, width and height, as fractions of the upright photo. */
export type ThingBox = [number, number, number, number]

export type Thing = {
  id: string
  kind: ThingKind
  /** Such as "Bicycle". Empty if the user marked it. */
  label: string | null
  box: ThingBox
  has_face: boolean
  marked: boolean
  subject: SubjectRef | null
  /** The user said who or which one it is. Otherwise it is a guess. */
  confirmed: boolean
}

export type PhotoThings = {
  /** Null if nobody asked to look at the photo. */
  status: 'waiting' | 'done' | 'failed' | null
  things: Thing[]
}

export type ThingMatch = {
  thing_id: string
  asset: ImageHubAsset
  confirmed: boolean
  /** Probably the same, or only similar. */
  probable: boolean
}
export type ThingMatches = { subject: SubjectRef | null; matches: ThingMatch[] }

export type Subject = SubjectRef & {
  kind: ThingKind
  hidden: boolean
  asset_count: number
  cover_thing_id: string | null
}

const send = <T>(method: string, path: string, body?: unknown) =>
  request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })

const recognition = '/v1/recognition'
export const getRecognition = () => request<RecognitionState>(recognition)
/** Deletes everything about what is turned off. */
export const switchRecognition = (wanted: { things: boolean; people: boolean }) =>
  send<RecognitionState>('PUT', recognition, wanted)
export const scanLibrary = () => send<RecognitionState>('POST', `${recognition}/photos`)
export const stopScanning = () => send<RecognitionState>('DELETE', `${recognition}/photos`)

export const fetchThings = (assetId: string) => request<PhotoThings>(`/v1/assets/${assetId}/things`)
/** The photo itself, then those that look most like it. */
export const fetchAlike = (assetId: string) =>
  request<{ photos: string[] }>(`/v1/assets/${assetId}/alike`)
/** Finds the outline around a place in the photo. Takes a few seconds. */
export const markThing = (assetId: string, place: { x: number; y: number; kind: string }) =>
  send<Thing>('POST', `/v1/assets/${assetId}/things`, place)

const thing = (id: string) => `/v1/things/${id}`
/** The person or thing, cut out of its photo. */
export const thingPicture = (id: string) => requireBase(`${thing(id)}/picture`)
export const fetchMatches = (id: string, everything: boolean) =>
  request<ThingMatches>(`${thing(id)}/matches${everything ? '?everything=true' : ''}`)
export const answerMatches = (id: string, answers: { same?: string[]; different?: string[] }) =>
  send<Thing>('POST', `${thing(id)}/same`, answers)
export const nameThing = (id: string, name: string) =>
  send<Thing>('PUT', `${thing(id)}/name`, { name })
/** It is somebody or something else than was guessed. */
export const refuseName = (id: string) => send<Thing>('POST', `${thing(id)}/wrong`)
export const hideThing = (id: string) => send<void>('DELETE', thing(id))

export const fetchSubjects = () => request<Subject[]>('/v1/subjects')
/** With the name of another one, both become one. */
export const changeSubject = (id: string, change: { name?: string; hidden?: boolean }) =>
  send<SubjectRef>('PATCH', `/v1/subjects/${id}`, change)
export const forgetSubject = (id: string) => send<void>('DELETE', `/v1/subjects/${id}`)
