import type { QuickFixClient } from '@JoMe92/quickfix-renderer/client.js'
import type { QuickFixAdjustments } from './client'

let nextId = 0

/** Only the first render transfers the bitmap. Its unedited pixels then belong to the worker. */
export class ThumbSource {
  private id = 'thumb:' + ++nextId
  private owner: Worker | null = null
  private users = 1
  readonly width: number
  readonly height: number

  constructor(
    private bitmap: ImageBitmap,
    edge?: number
  ) {
    const scale = edge ? Math.min(1, edge / Math.max(bitmap.width, bitmap.height)) : 1
    this.width = Math.max(1, Math.round(bitmap.width * scale))
    this.height = Math.max(1, Math.round(bitmap.height * scale))
  }

  get bytes() {
    // A tile can leave after decoding but before the worker scales its bitmap.
    return this.owner ? this.width * this.height * 4 : this.bitmap.width * this.bitmap.height * 4
  }

  /** A render waiting for a patch can outlive the cache entry. */
  retain() {
    this.users++
    return this
  }

  release() {
    if (--this.users) return
    if (this.owner) this.owner.postMessage({ type: 'REMOVE_THUMB', payload: { id: this.id } })
    else this.bitmap.close()
  }

  render(client: QuickFixClient, worker: Worker, adjustments: QuickFixAdjustments) {
    const bitmap = this.owner ? null : this.bitmap
    this.owner = worker
    return client.render(bitmap, this.width, this.height, adjustments, this.id)
  }
}
