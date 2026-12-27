import {
  onMobileData,
  mobileData,
  permission,
  reasonToAsk,
  type Permission,
} from '../../shared/mobileData'
import type { MobileDataReason } from '../../shared/offline'

/** Every file that is sent goes to an address below this one. */
const UPLOADS = ['/v1/uploads/']

/**
 * Whether an import may go on sending. It can begin on Wi-Fi and take hours, so what counts is not
 * only the answer at its start.
 */
export class DataGate {
  private permissions: Permission[] = []
  private stop = new AbortController()

  /** Pass how much is still to be sent. */
  constructor(private bytesLeft: () => number) {}

  /** Breaks off what is on its way when the gate shuts. */
  get signal() {
    return this.stop.signal
  }

  add(allowed: Permission) {
    if (allowed.reason) this.permissions.push(allowed)
  }

  /** Asks the user, if it is needed. Resolves to whether it may go on. */
  async open(): Promise<boolean> {
    const allowed = await permission(this.bytesLeft(), UPLOADS)
    if (allowed) this.add(allowed)
    return allowed !== null
  }

  /** Null while it is open, or why it is shut. */
  async whyShut(): Promise<MobileDataReason | null> {
    const reason = await reasonToAsk(this.bytesLeft())
    if (!reason || !this.permissions.length) return reason
    // Nobody has been asked about these.
    if (reason === 'choice') return reason
    if (this.permissions.some((one) => one.reason === 'month')) return null
    return mobileData()?.reason === 'month' ? 'month' : null
  }

  breakOff() {
    this.stop.abort()
    this.stop = new AbortController()
  }

  /** The import is over. */
  close() {
    this.permissions.forEach((one) => one.end())
    this.permissions = []
  }
}

export const askForUploads = (files: readonly File[]) =>
  permission(
    files.reduce((sum, { size }) => sum + size, 0),
    UPLOADS
  )

/** Resolves when the network or a setting has changed. */
export const nextChange = () =>
  new Promise<void>((resolve) => {
    const end = onMobileData(() => {
      end()
      resolve()
    })
  })
