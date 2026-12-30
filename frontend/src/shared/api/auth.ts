import { isKept, read } from './early'
import { errorFrom, request } from './request'

export type AuthUser = {
  id: string
  email: string
  /** Set up the server, and manages its accounts. */
  is_owner: boolean
  /** Whether a code of an app is asked for at each login. */
  second_factor: boolean
  /** The server requires a second factor even after setup is complete. */
  second_factor_required?: boolean
  /** The server requires one, so nothing else works before it is set up. */
  second_factor_missing?: boolean
  /** Whether to offer the tools for scans of film. Servers up to 0.52 do not know it. */
  analog_tools?: boolean
  /** Logins from unknown devices since the user last looked at the list. */
  new_devices?: number
  /** Kinds of events about the login on other devices, since then. */
  login_changes?: string[]
}

export type Credentials = { email: string; password: string }

export type Device = {
  id: string
  name: string
  ip_address: string | null
  created_at: string
  last_seen_at: string
  current: boolean
  new: boolean
}

export type SecurityEvent = {
  kind: string
  email: string | null
  detail: string | null
  device: string | null
  ip_address: string | null
  created_at: string
}

export type Account = {
  id: string
  email: string
  is_owner: boolean
  locked: boolean
  second_factor: boolean
  created_at: string
  last_seen_at: string | null
  used_bytes: number
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

export const signup = (payload: Credentials & { setup_code?: string }) =>
  post<AuthUser>('/auth/signup', payload)
/** Fails with status 428 if the code of the second factor is missing. */
export const login = (payload: Credentials & { code?: string }) =>
  post<AuthUser>('/auth/login', payload)
export const changeMe = (change: { analog_tools: boolean }) =>
  request<AuthUser>('/auth/me', { method: 'PATCH', body: JSON.stringify(change) })
export const logout = () => post<void>('/auth/logout')
export const changePassword = (payload: { current_password: string; new_password: string }) =>
  post<void>('/auth/password', payload)

export type SignupState = { open: boolean; needs_code: boolean }

/** A missing or incomplete answer cannot tell us which password to ask for. */
export async function signupState(signal: AbortSignal): Promise<SignupState | null> {
  const state = await request<SignupState>('/auth/signup', { signal })
  return typeof state?.open === 'boolean' &&
    typeof state.needs_code === 'boolean' &&
    (state.open || !state.needs_code)
    ? state
    : null
}

export const DEVICES_KEY = ['auth', 'devices']
export const fetchDevices = () => request<Device[]>('/auth/devices')
/** Only an explicit "That was me" also confirms other changes to the login. */
export const devicesSeen = (ids?: string[]) =>
  post<void>('/auth/devices:seen', ids ? { ids } : undefined)
export const logOutDevice = (id: string) =>
  request<void>(`/auth/devices/${id}`, { method: 'DELETE' })
export const logOutOthers = () => post<void>('/auth/devices:log-out-others')

export const prepareSecondFactor = (own_password: string) =>
  post<{ secret: string; qr_code: string }>('/auth/second-factor', { own_password })
export const turnOnSecondFactor = (code: string) =>
  request<{ codes: string[] }>('/auth/second-factor', {
    method: 'PUT',
    body: JSON.stringify({ code }),
  })
export const turnOffSecondFactor = (payload: { own_password: string; code: string }) =>
  post<void>('/auth/second-factor:remove', payload)

export const fetchEvents = (everybody = false) =>
  request<SecurityEvent[]>(`/auth/events${everybody ? '?everybody=true' : ''}`)

/** For the owner. Each change asks for the own password once more. */
export const ACCOUNTS_KEY = ['auth', 'accounts']
export const fetchAccounts = () => request<Account[]>('/auth/accounts')
export const addAccount = (payload: Credentials & { own_password: string }) =>
  post<AuthUser>('/auth/accounts', payload)
export const lockAccount = (id: string, payload: { own_password: string; locked: boolean }) =>
  post<void>(`/auth/accounts/${id}/lock`, payload)
export const resetPassword = (
  id: string,
  payload: { own_password: string; new_password: string; remove_second_factor: boolean }
) => post<void>(`/auth/accounts/${id}/password`, payload)
export const deleteAccount = (id: string, payload: { own_password: string }) =>
  post<void>(`/auth/accounts/${id}/delete`, payload)

export async function me(): Promise<AuthUser> {
  const res = await read('/auth/me')
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as AuthUser
}

/** The account as the server knows it now. Null without a connection, where the app has an old one. */
export async function accountNews(): Promise<AuthUser | null> {
  const res = await read('/auth/me')
  if (!res.ok) throw await errorFrom(res)
  return isKept(res) ? null : ((await res.json()) as AuthUser)
}
