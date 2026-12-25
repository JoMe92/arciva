import { request } from './request'

/** What other computers can do for this server. */
export type WorkKind = 'develop' | 'recognize' | 'render' | 'combine'

export type HelperState = 'working' | 'ready' | 'paused' | 'outdated' | 'resting' | 'away'

export type HelperWork = {
  kind: WorkKind
  enabled: boolean
  in_work: number
  done_today: number
  /** Set after several failures, when it gets nothing for a while. */
  rests_until: string | null
  problem: string | null
}

export type Helper = {
  id: string
  name: string
  system: string | null
  version: string | null
  ip_address: string | null
  state: HelperState
  created_at: string
  last_seen_at: string | null
  /** Whether the server knows its network card. */
  can_be_woken: boolean
  /** Whether the server may wake it on its own. */
  wakes: boolean
  woken_at: string | null
  work: HelperWork[]
}

export type Work = {
  kind: WorkKind
  waiting: number
  in_work: number
  /** Of the server itself. */
  in_work_here: number
  done_today: number
  done_today_here: number
  failed: number
  failed_photos: { asset_id: string; name: string }[]
  seconds_left: number | null
}

export type DevicesOverview = {
  /** Empty if the server does not know a useful one. */
  name: string
  version: string
  /** Whether the server works as well while others help. */
  server_helps: boolean
  helpers: Helper[]
  work: Work[]
}

/** This computer as a helper of another Arciva. Only the desktop application can be one. */
export type Helping = {
  available: boolean
  connected: boolean
  /** The other server does not want its help any more. */
  removed: boolean
  name: string
  server: string | null
  active: boolean
  with_computer: boolean
  state:
    | 'connecting'
    | 'ready'
    | 'working'
    | 'paused'
    | 'resting'
    | 'outdated'
    | 'unreachable'
    | 'foreign'
    | 'removed'
    | 'stopped'
    | 'paused_here'
    | 'off_hours'
    | null
  in_work: number
  done: number
  failed: number
  version: string
  server_version: string | null
  problem: string | null
  /** Paused at this computer, such as next to the clock of Windows. */
  paused: boolean
  /** When it helps, such as "22:00-07:00". Null for all hours. */
  hours: string | null
  /** Whether it may use the graphics card, and what became of that. */
  graphics: boolean
  graphics_state: 'untried' | 'used' | 'unusable' | null
  /** The name of the card, or what is wrong with it. */
  graphics_note: string | null
}

export const HELPERS_KEY = ['helpers']
export const HELPING_KEY = ['helping']

const send = <T>(path: string, method: string, body?: unknown) =>
  request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) })

export const fetchHelpers = () => request<DevicesOverview>('/v1/helpers')
export const createHelperCode = (own_password: string) =>
  send<{ code: string; expires_at: string }>('/v1/helpers/code', 'POST', { own_password })
export const letServerHelp = (server_helps: boolean) =>
  send<{ server_helps: boolean }>('/v1/helpers/settings', 'PUT', { server_helps })
export const tryWorkAgain = (kind: WorkKind) =>
  send<void>('/v1/helpers/try-again', 'POST', { kind })
export const changeHelper = (
  id: string,
  change: {
    name?: string
    paused?: boolean
    wakes?: boolean
    kinds?: Partial<Record<WorkKind, boolean>>
  }
) => send<void>(`/v1/helpers/${id}`, 'PATCH', change)
export const wakeHelper = (id: string) => send<void>(`/v1/helpers/${id}/wake`, 'POST')
export const removeHelper = (id: string) => send<void>(`/v1/helpers/${id}`, 'DELETE')

export const fetchHelping = () => request<Helping>('/v1/helping')
export const startHelping = (body: {
  server: string
  code: string
  name: string
  with_computer: boolean
}) => send<Helping>('/v1/helping', 'POST', body)
export const changeHelping = (change: {
  active?: boolean
  with_computer?: boolean
  graphics?: boolean
  paused?: boolean
  hours?: string | null
}) => send<Helping>('/v1/helping', 'PATCH', change)
export const stopHelping = () => send<{ server_knows: boolean }>('/v1/helping', 'DELETE')
