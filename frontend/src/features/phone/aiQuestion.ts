import { useSyncExternalStore } from 'react'

const key = (userId: string) => `arciva-phone-ai-asked-${userId}`

/** One time is enough for each account, as the settings have the same choice. */
export const wasAsked = (userId: string) => Boolean(window.localStorage.getItem(key(userId)))
export const rememberAsked = (userId: string) =>
  window.localStorage.setItem(key(userId), new Date().toISOString())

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
