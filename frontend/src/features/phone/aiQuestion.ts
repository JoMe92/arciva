import { useSyncExternalStore } from 'react'

const key = (userId: string) => `arciva-phone-ai-asked-${userId}`

/** One time is enough for each account, as the settings have the same choice. */
export const wasAsked = (userId: string) => Boolean(window.localStorage.getItem(key(userId)))
export const rememberAsked = (userId: string) =>
  window.localStorage.setItem(key(userId), new Date().toISOString())

const owedKey = (userId: string) => `arciva-phone-ai-no-${userId}`

/**
 * A “No” after a “Yes” that may have arrived. It is kept until the server has it, because the
 * app can be closed before.
 */
export const owesNo = (userId: string) => Boolean(window.localStorage.getItem(owedKey(userId)))
export const oweNo = (userId: string) => window.localStorage.setItem(owedKey(userId), '1')
export const settleNo = (userId: string) => window.localStorage.removeItem(owedKey(userId))

let wanted = false
const listeners = new Set<() => void>()
const set = (next: boolean) => {
  wanted = next
  listeners.forEach((tell) => tell())
}

/** After the first rule of a backup. The page that made it may show something else by then. */
export const askAboutPhoneAi = () => set(true)
export const endPhoneAiQuestion = () => set(false)

export const useAiQuestionWanted = () =>
  useSyncExternalStore(
    (tell) => {
      listeners.add(tell)
      return () => listeners.delete(tell)
    },
    () => wanted
  )
