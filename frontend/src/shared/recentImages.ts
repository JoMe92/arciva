import { createContext } from 'react'

/** Only addresses, never elements or pixels. The key changes when the photo is turned. */
export class RecentImages {
  private readonly files = new Map<string, string>()

  private readonly ahead = new Map<string, { image: HTMLImageElement; users: number }>()

  constructor(
    readonly account: string | null,
    private readonly limit = 2048
  ) {}

  get(src?: string | null) {
    return src ? this.files.get(src) : undefined
  }

  note(src: string, selected = src) {
    // A tile coming back to the screen refreshes its place on load.
    this.files.delete(src)
    this.files.set(src, selected)
    if (this.files.size > this.limit) this.files.delete(this.files.keys().next().value!)
    if (src !== selected) this.note(selected)
  }

  /** Only the last viewer to leave a neighbour may cancel its request. */
  preload(src: string) {
    if (this.get(src)) return
    let task = this.ahead.get(src)
    if (!task) {
      const image = new Image()
      task = { image, users: 0 }
      this.ahead.set(src, task)
      image.fetchPriority = 'low'
      image.onload = () => {
        this.ahead.delete(src)
        this.note(src)
      }
      image.onerror = () => this.ahead.delete(src)
      image.src = src
    }
    task.users++
    return () => {
      if (--task.users || this.ahead.get(src) !== task) return
      this.ahead.delete(src)
      task.image.onload = task.image.onerror = null
      if (!task.image.complete) task.image.removeAttribute('src')
    }
  }

  forget(src: string) {
    this.files.delete(src)
  }
}

export const ImageHistory = createContext(new RecentImages(null))

/** The thumbnail of the open photo also holds its place in the viewer. */
export const OpenThumbnail = createContext(false)
