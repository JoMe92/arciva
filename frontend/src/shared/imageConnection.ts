/** Browsers without Network Information still give us the time of the last region. */
type Connection = EventTarget & {
  saveData?: boolean
  effectiveType?: string
  downlink?: number
}

export const connection = () => (navigator as Navigator & { connection?: Connection }).connection

export function limitedConnection() {
  const net = connection()
  return Boolean(
    net?.saveData ||
    (net?.effectiveType && net.effectiveType !== '4g') ||
    (net?.downlink !== undefined && net.downlink < 10)
  )
}
