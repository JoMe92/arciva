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
}

export type CardImport = Pick<Card, 'tree' | 'name' | 'photos'> & {
  account: string
  project?: string
  /** If the project is new. */
  title?: string
  /** The name of the folder on the phone. */
  folder?: string
  copy: boolean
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
export const retryCardImport = () => call('tryAgain')
export const closeCardImport = () => call('close')
