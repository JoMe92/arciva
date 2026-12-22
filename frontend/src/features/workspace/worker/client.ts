import { QuickFixClient } from '@JoMe92/quickfix-renderer/client.js'
import QuickFixWorker from './worker?worker'

export type { QuickFixAdjustments } from '@JoMe92/quickfix-renderer/quickfix_renderer.js'

let instance: QuickFixClient | null = null
let ready: Promise<QuickFixClient> | null = null

/** Resolves once the WASM renderer can accept work; a failed start is retried on the next call. */
export function getQuickFixClient(): Promise<QuickFixClient> {
  if (!ready) {
    const client = new QuickFixClient(new QuickFixWorker())
    instance = client
    ready = client.init({}).then(
      () => client,
      (error) => {
        disposeQuickFixClient()
        throw error
      }
    )
  }
  return ready
}

function disposeQuickFixClient() {
  instance?.dispose()
  instance = null
  ready = null
}

if (import.meta.hot) {
  import.meta.hot.dispose(disposeQuickFixClient)
}
