import type { ImageHubAssetFilters } from './hub'
import { request } from './request'

/** What the AI may see of a phone: nothing, all, or all but screenshots and documents. */
export type PhoneConsent = 'no' | 'photos' | 'yes'

export type AiProgram = 'claude' | 'codex'

export type AiState = {
  /** Older servers choose one program for everyone. */
  program_id?: AiProgram
  programs?: { id: AiProgram; name: string; company: string; installed: boolean }[]
  /** "Claude Code" or "Codex". */
  program: string
  /** Who receives the photos. */
  company: string
  /** Receives questions and descriptions for the search, if somebody else. */
  search_service: string | null
  search_company?: string | null
  /** The search by meaning works, with descriptions or with the look of the photos. */
  can_search: boolean
  /** It may start without being asked. */
  searches_by_itself: boolean
  /** The program is installed on the server. */
  installed: boolean
  signed_in: boolean
  /** Run by the user on the server. Arciva never sees the credentials. */
  sign_in_command: string | null
  enabled: boolean
  /** Why the photos wait. */
  problem: string | null
  /** When the limit of the plan ends, if that is the problem and known. */
  resets_at: string | null
  /** Photos nobody asked about yet. */
  new: number
  waiting: number
  done: number
  failed: number
  /** Judged by an earlier version, which kept no reasons. */
  unexplained: number
  /** Missing if the server is older, see `phoneConsentOf`. */
  phone?: PhoneConsent
  /** Whether the user has said so. An older server does not tell, and then nobody is asked. */
  phone_answered?: boolean
}

/** An older server never says it. What it may send, it has not asked for. */
export const phoneConsentOf = (state: AiState | undefined): PhoneConsent => state?.phone ?? 'no'

const path = '/v1/ai'

const codexLogin = `${path}/codex/sign-in`

export const startCodexSignIn = (account: string) =>
  request<{ id: string; code: string }>(codexLogin, {
    method: 'POST',
    body: JSON.stringify({ account }),
    cache: 'no-store',
  })

export const waitingForCodex = (id: string) =>
  request<boolean>(`${codexLogin}/${id}`, { cache: 'no-store' })

export const cancelCodexSignIn = (id: string) =>
  request<void>(`${codexLogin}/${id}`, { method: 'DELETE' })

export const getAi = () => request<AiState>(path)
/** The account is the one of the page: in another tab, somebody else can have logged in. */
export const chooseAiProgram = (program: AiProgram, account: string) =>
  request<AiState>(`${path}/program`, {
    method: 'PUT',
    body: JSON.stringify({ program, account }),
  })
export const switchAi = (enabled: boolean, account?: string, program?: AiProgram) =>
  request<AiState>(path, {
    method: 'PUT',
    body: JSON.stringify({ enabled, account, program }),
  })
/** Only for a server with `phone-ai`. Photos that are allowed now are not sent by themselves. */
export const allowPhonePhotos = (consent: PhoneConsent, account?: string) =>
  request<AiState>(`${path}/phone`, {
    method: 'PUT',
    body: JSON.stringify({ consent, account }),
  })
/** Asks for all photos that have no description yet. */
export const analyzeLibrary = () => request<AiState>(`${path}/photos`, { method: 'POST' })

/** Has photos looked at once more: these, or all that were judged without reasons. */
export const judgeAgain = (assetIds?: string[]) =>
  request<AiState>(`${path}/photos`, {
    method: 'POST',
    body: JSON.stringify({ again: true, asset_ids: assetIds }),
  })

/** A program with the plan of the user, or the text service. */
export type Chooser = AiProgram | 'service'

export type SearchState = {
  /** The name of the text service, for example "TensorX". */
  service: string
  /** Whose key it is. The key itself never leaves the server. */
  key: 'own' | 'server' | null
  key_end: string | null
  /** Why the service refuses the key. */
  problem: string | null
  /** The service makes embeddings of the descriptions. */
  prepare: boolean
  prepared: number
  described: number
  /** Who decides which photos fit. */
  chooser: Chooser
  programs: {
    id: AiProgram
    name: string
    installed: boolean
    signed_in: boolean
    sign_in_command: string | null
  }[]
  by_itself: boolean
  /**
   * Whether the look of the photos is compared as well, on the server itself. Waiting: it
   * still loads its model, or has looked at no photo yet. An older server does not say.
   */
  look: 'on' | 'waiting' | 'off' | null
  /** How many descriptions are read for one question at most. */
  candidates: number
}

const searchPath = `${path}/search/settings`
const keyPath = `${path}/search/key`

/** The app can be newer than its server, which then says less. */
const search = (url: string, init?: RequestInit) =>
  request<SearchState>(url, init).then((state) => ({
    ...state,
    look: state.look ?? null,
    candidates: state.candidates ?? 120,
  }))

export const getSearch = () => search(searchPath)
export const changeSearch = (
  changes: Partial<Pick<SearchState, 'prepare' | 'chooser' | 'by_itself'>>
) => search(searchPath, { method: 'PATCH', body: JSON.stringify(changes) })
/** The server tries the key first, and stores it only if it works. */
export const saveServiceKey = (key: string) =>
  search(keyPath, { method: 'PUT', body: JSON.stringify({ key }) })
export const deleteServiceKey = () => search(keyPath, { method: 'DELETE' })

/** What a suggested rating is based on. */
export type AiOpinion = {
  /** From 0 to 100. */
  score: number
  rating: number
  /** What the photo seems to aim for. */
  intent: string | null
  parts: {
    name: 'technique' | 'composition' | 'subject'
    score: number
    weight: number
    /** Unknown if an earlier version judged the photo. */
    reason: string | null
  }[]
  /** What developing or cropping could make better. */
  improve: string[]
  judge: string | null
  judged_at: string | null
  /** Only for photos of a phone, and missing if the server is older. */
  worth?: AiWorth | null
}

export type DiscardReason = 'accident' | 'outdated' | 'short-lived' | 'no-content'

/** Whether the owner still needs a photo of the phone. */
export type AiWorth = {
  /** How much it would be missed in a year, from 0 to 100. */
  missed: number
  /** A newer server may know more of them. */
  reason: DiscardReason | (string & {}) | null
  sentence: string
  /** The AI suggests to delete it. */
  suggested: boolean
}
export const getOpinion = (assetId: string) => request<AiOpinion>(`${path}/photos/${assetId}`)

/** Counts only once the user takes it over. */
export type AiSuggestion = {
  rating: number
  pick: boolean
  /** The user will hardly miss it. Missing if the server is older. */
  discard?: boolean
}
export const getSuggestions = (projectId: string) =>
  request<Record<string, AiSuggestion>>(`${path}/suggestions?project_id=${projectId}`)

const post = <T>(action: string, body: unknown) =>
  request<T>(`${path}/${action}`, { method: 'POST', body: JSON.stringify(body) })

export type AcceptedRatings = {
  /** For taking it back. */
  links: string[]
  photos: number
  /** The user has rated these already. */
  kept: number
  /** Only photos in a project have a rating. */
  without_project: number
}
export const acceptRatings = (assetIds: string[], projectId?: string) =>
  post<AcceptedRatings>('ratings:accept', { asset_ids: assetIds, project_id: projectId })
export const takeBackRatings = (links: string[]) => post<void>('ratings:take-back', { links })

/** What the question says about date, rating or people. All photos found meet it. */
export type SearchCondition = { id: string; label: string }
export type SearchAnswer = {
  /** The best first. */
  photos: string[]
  /** Photos that cannot be found, as nobody has looked at them. */
  missed: number
  /** Photos that fit as well, but are too many to be listed. */
  more: number
  conditions: SearchCondition[]
  /** Why no AI chose the photos, so that only their look counts. */
  problem: string | null
}
/** Photos that fit what the question means, without the conditions the user took back. */
export const searchByMeaning = (
  question: string,
  projectId?: string,
  without: string[] = [],
  source?: ImageHubAssetFilters['source']
) =>
  post<SearchAnswer>('search', {
    question,
    project_id: projectId,
    without: without.length ? without : undefined,
    source,
  })
