/** Both the unedited pixels and the results count, including those of different sizes. */
export class PixelCache<T> {
  private entries = new Map<string, { value: T; bytes: number }>()
  private used = 0

  constructor(private readonly limit: number) {}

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

  put(key: string, value: T, bytes: number) {
    this.used -= this.entries.get(key)?.bytes ?? 0
    this.entries.delete(key)
    this.used += bytes
    this.entries.set(key, { value, bytes })
    for (const [oldest, kept] of this.entries) {
      // A single large picture must still reach the next render.
      if (this.used <= this.limit || oldest === key) break
      this.entries.delete(oldest)
      this.used -= kept.bytes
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
