/** Both the unedited pixels and the results count, including those of different sizes. */
export class PixelCache<T> {
  private entries = new Map<string, { value: T; bytes: number }>()
  private used = 0

  constructor(
    private readonly limit: number,
    private readonly release?: (value: T) => void
  ) {}

  get(key: string) {
    const known = this.entries.get(key)
    if (!known) return
    this.entries.delete(key)
    this.entries.set(key, known)
    return known.value
  }

  has(key: string) {
    return this.entries.has(key)
  }

  delete(key: string) {
    const entry = this.entries.get(key)
    if (!entry) return
    this.used -= entry.bytes
    this.entries.delete(key)
    this.release?.(entry.value)
  }

  put(key: string, value: T, bytes: number) {
    this.delete(key)
    this.used += bytes
    this.entries.set(key, { value, bytes })
    for (const oldest of this.entries.keys()) {
      // A single large picture must still reach the next render.
      if (this.used <= this.limit || oldest === key) break
      this.delete(oldest)
    }
  }
}

/** Android's WebView shares the phone with the decoder and the renderer. */
export function previewBudget(phone: boolean, gib?: number) {
  const mb = phone ? Math.min(96, Math.max(24, (gib || 4) * 12)) : 200
  return mb * 1024 * 1024
}

/** Use timings of several drafts so that loading an effect once cannot lower the quality. */
export class DraftSize {
  private slow = 0
  private fast = 0
  private index = 0
  private readonly sizes = [512, 640, 800, 960]

  constructor(gib?: number) {
    this.index = !gib || gib <= 4 ? 1 : 3
  }

  get edge() {
    return this.sizes[this.index]
  }

  observe(ms: number) {
    this.slow = ms > 45 ? this.slow + 1 : 0
    this.fast = ms < 18 ? this.fast + 1 : 0
    if (this.slow >= 3 || this.fast >= 12) {
      this.index = Math.min(this.sizes.length - 1, Math.max(0, this.index + (this.slow ? -1 : 1)))
      this.slow = this.fast = 0
    }
  }
}

type OpenPhoto = { assetId: string; url: string; account: string | null }
const openPhotos = new Set<OpenPhoto>()

/** Mask and guide tools receive the photo address without the view's account. */
export function registerOpenPhoto(photo: OpenPhoto) {
  openPhotos.add(photo)
  return () => {
    openPhotos.delete(photo)
  }
}

export function accountOfOpenPhoto(assetId: string, url: string) {
  let owner: string | null | undefined
  for (const view of openPhotos) {
    if (view.assetId !== assetId || view.url !== url) continue
    if (owner !== undefined && owner !== view.account) return
    owner = view.account
  }
  return owner
}
