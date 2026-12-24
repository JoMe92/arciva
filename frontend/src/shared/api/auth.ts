import { read } from './early'
import { errorFrom, request } from './request'

export type AuthUser = {
  id: string
  email: string
}

export type Credentials = { email: string; password: string }

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })

export const signup = (payload: Credentials) => post<AuthUser>('/auth/signup', payload)
export const login = (payload: Credentials) => post<AuthUser>('/auth/login', payload)
export const logout = () => post<void>('/auth/logout')
/** Creates an account for somebody else. */
export const addAccount = (payload: Credentials) => post<AuthUser>('/auth/accounts', payload)
export const changePassword = (payload: { current_password: string; new_password: string }) =>
  post<void>('/auth/password', payload)
/** Whether the server still waits for its first account. */
export const signupOpen = () => request<{ open: boolean }>('/auth/signup').then(({ open }) => open)

export async function me(): Promise<AuthUser> {
  const res = await read('/auth/me')
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as AuthUser
}
