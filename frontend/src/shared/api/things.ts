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
  /** The assistant may learn the names. Missing before version 0.55. */
  tell_names?: boolean
  /** The graphics card the server uses for it. */
  graphics?: string | null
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

export type ThingPhoto = {
  thing_id: string
  asset: ImageHubAsset
  /** The user said so. Otherwise it is a guess. */
  confirmed: boolean
}

/** All photos of somebody or something, or clear faces that belong to nobody. */
export type ThingPhotos = {
  subject: SubjectRef | null
  kind: ThingKind
  hidden: boolean
  total: number
  confirmed: number
  photos: ThingPhoto[]
  next_cursor: number | null
}

/** Are these two the same person? */
export type SubjectQuestion = {
  known: SubjectRef
  other: SubjectRef
  known_thing_id: string
  other_thing_id: string
}

const send = <T>(method: string, path: string, body?: unknown) =>
  request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })

const recognition = '/v1/recognition'
export const getRecognition = () => request<RecognitionState>(recognition)
/** Deletes everything about what is turned off. */
export const switchRecognition = (wanted: {
  things: boolean
  people: boolean
  tell_names?: boolean
}) => send<RecognitionState>('PUT', recognition, wanted)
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
/** What nobody has confirmed first, the least certain on top. */
export const fetchSubjectPhotos = (id: string, cursor: number) =>
  request<ThingPhotos>(`/v1/subjects/${id}/photos?cursor=${cursor}`)
export const fetchUnknownFaces = (cursor: number) =>
  request<ThingPhotos>(`/v1/subjects/unknown?cursor=${cursor}`)
/** Also takes out others that look like a refused one, and says how many. */
export const answerPhotos = (id: string, answers: { same?: string[]; different?: string[] }) =>
  send<{ others: number }>('POST', `/v1/subjects/${id}/answers`, answers)
/** They are all the one with this name, and nobody else. */
export const nameThings = (things: string[], name: string) =>
  send<SubjectRef>('PUT', '/v1/things/name', { things, name })
export const fetchQuestions = () => request<SubjectQuestion[]>('/v1/subjects/questions')
/** The name of the first one stays. `seen` are the faces the user has compared. */
export const mergeSubjects = (id: string, other: string, seen: string[]) =>
  send<SubjectRef>('POST', `/v1/subjects/${id}/merge`, { other, seen })
export const forgetSubject = (id: string) => send<void>('DELETE', `/v1/subjects/${id}`)
