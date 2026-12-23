import { request } from './request'

export type AiState = {
  /** "Claude Code" or "Codex". */
  program: string
  /** Who receives the photos. */
  company: string
  /** Receives questions and descriptions for the search, if somebody else. */
  search_service: string | null
  /** The program is installed on the server. */
  installed: boolean
  signed_in: boolean
  /** Run by the user on the server. Arciva never sees the credentials. */
  sign_in_command: string | null
  enabled: boolean
  /** Why the photos wait. */
  problem: string | null
  /** Photos nobody asked about yet. */
  new: number
  waiting: number
  done: number
  failed: number
}

const path = '/v1/ai'

export const getAi = () => request<AiState>(path)
export const switchAi = (enabled: boolean) =>
  request<AiState>(path, {
    method: 'PUT',
    body: JSON.stringify({ enabled }),
  })
/** Asks for all photos that have no description yet. */
export const analyzeLibrary = () => request<AiState>(`${path}/photos`, { method: 'POST' })

/** Counts only once the user takes it over. */
export type AiSuggestion = { rating: number; pick: boolean }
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

/** Photos that fit what the question means, the best first. */
export const searchByMeaning = (question: string, projectId?: string) =>
  post<{ photos: string[]; searched: number }>('search', { question, project_id: projectId })
