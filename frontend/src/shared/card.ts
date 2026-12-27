import { askBefore } from './mobileData'
import { callNative } from './native'

/** A folder of a memory card or drive that the user has chosen. */
export type Card = {
  tree: string
  name: string
  photos: number
  bytes: number
  /** Of the phone. */
  freeBytes: number
  canCopy: boolean
}

/** Why the import waits for the user, or the message of the server. */
export type CardProblem =
  | 'signed-out'
  | 'other-account'
  | 'card-gone'
  | 'no-space'
  | 'other-server'
  | 'no-connection'
  /** An error of the app. */
  | 'unexpected'
  /** It would go on with mobile data that nobody has allowed. */
  | 'wifi'
  | 'month'
  | 'choice'
  | (string & {})

export type CardStatus = {
  /** Without one, there is no import. */
  name?: string
  /** To the phone first. The backup sends the photos later. */
  copy?: boolean
  project?: string | null
  photos?: number
  done?: number
  finished?: boolean
  problem?: CardProblem | null
  failed?: { name: string; reason: string }[]
  /** Copies that only Arciva sees, and not after it was installed again. Older apps have none. */
  besides?: number
  /** The file at the moment, while the import runs. */
  sending?: string
  bytes?: number
  totalBytes?: number
  /** What was still to be sent when it stopped. */
  bytesLeft?: number
}

export type CardImport = Pick<Card, 'tree' | 'name' | 'photos'> & {
  account: string
  project?: string
  /** If the project is new. */
  title?: string
  /** The name of the folder on the phone. */
  folder?: string
  copy: boolean
} & MobileDataAnswer

/** Whether the import may use mobile data, and then also more than what is left of the month. */
export type MobileDataAnswer = { mobileData?: boolean; pastLimit?: boolean }

/** Null if the user does not want it now. */
export async function askForCard(bytes: number): Promise<MobileDataAnswer | null> {
  const answer = await askBefore(bytes)
  return answer && { mobileData: answer.reason !== null, pastLimit: answer.reason === 'month' }
}

const call = <T = CardStatus>(method: string, options: object = {}) =>
  callNative<T>('ArcivaCard', method, options)

export const CARD_KEY = ['card-import']
export const fetchCardImport = () => call('status')
/** Resolves to null if the user has chosen nothing. */
export const chooseCard = async () => {
  const card = await call<Card | null | undefined>('choose')
  return card?.tree ? card : null
}
export const startCardImport = (wanted: CardImport) => call('start', wanted)
export const retryCardImport = (answer: MobileDataAnswer = {}) => call('tryAgain', answer)
export const closeCardImport = () => call('close')
