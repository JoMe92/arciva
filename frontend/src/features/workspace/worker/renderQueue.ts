export type Priority = 'photo' | 'tile'

type Waiting = { start: () => void; priority: Priority; signal: AbortSignal }

/** The renderer runs one turn at a time. Reads can overlap, with room for the open photo. */
export class RenderQueue {
  private waiting = new Set<Waiting>()
  private running = 0
  private tiles = 0
  private consecutive = 0

  constructor(
    private limit = 1,
    private tileLimit = limit
  ) {}

  run<T>(priority: Priority, signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted()
      const cancel = () => {
        this.waiting.delete(job)
        reject(signal.reason)
      }
      const job = {
        priority,
        signal,
        start: async () => {
          // A running WASM call owns the renderer until its answer, even if its view leaves.
          signal.removeEventListener('abort', cancel)
          this.running++
          if (job.priority === 'tile') this.tiles++
          try {
            resolve(await work())
          } catch (error) {
            reject(error)
          } finally {
            this.running--
            if (job.priority === 'tile') this.tiles--
            this.next()
          }
        },
      }
      signal.addEventListener('abort', cancel, { once: true })
      this.waiting.add(job)
      this.next()
    })
  }

  /** A tile may already have queued the file the open photo needs. */
  promote(signal: AbortSignal) {
    for (const job of this.waiting) {
      if (job.signal !== signal) continue
      job.priority = 'photo'
      this.next()
      break
    }
  }

  private next() {
    if (this.running >= this.limit) return
    let photo: Waiting | undefined
    let tile: Waiting | undefined
    for (const job of this.waiting) {
      if (job.priority === 'photo') photo ??= job
      else tile ??= job
      if (photo && tile) break
    }
    if (this.tiles >= this.tileLimit) tile = undefined
    const job = tile && this.consecutive >= 3 ? tile : (photo ?? tile)
    if (!job) return
    this.consecutive = tile && job === photo ? this.consecutive + 1 : 0
    this.waiting.delete(job)
    job.start()
  }
}

const reads = new RenderQueue(4, 3)

type Reading<T> = {
  stop: AbortController
  users: number
  result: Promise<Input<T>>
}

/** Transferring a bitmap or buffer consumes it for all readers. */
export type Input<T> = { value?: T; take: () => T }

/** A request holds a share until its render has finished, failed or been abandoned. */
export class SharedInputs<T> {
  private pending = new Map<string, Reading<T>>()

  constructor(private release?: (value: T) => void) {}

  read(
    key: string,
    priority: Priority,
    signal: AbortSignal,
    load: (signal: AbortSignal) => Promise<T>
  ): Promise<Input<T>> {
    signal.throwIfAborted()
    let entry = this.pending.get(key)
    if (!entry) {
      const stop = new AbortController()
      const result = reads.run(priority, stop.signal, async () => {
        const value = await load(stop.signal)
        if (stop.signal.aborted) {
          this.release?.(value)
          stop.signal.throwIfAborted()
        }
        const input: Input<T> = {
          value,
          take: () => {
            if (input.value === undefined) throw new Error('Input was already transferred')
            this.pending.delete(key)
            input.value = undefined
            return value
          },
        }
        return input
      })
      entry = { stop, result, users: 0 }
      this.pending.set(key, entry)
    } else if (priority === 'photo') reads.promote(entry.stop.signal)
    const current = entry
    current.users++
    return new Promise((resolve, reject) => {
      signal.addEventListener(
        'abort',
        () => {
          reject(signal.reason)
          if (--current.users || this.pending.get(key) !== current) return
          this.pending.delete(key)
          current.stop.abort()
          if (this.release)
            void current.result.then(
              ({ value }) => {
                if (value) this.release?.(value)
              },
              () => undefined
            )
        },
        { once: true }
      )
      current.result.then(resolve, reject)
    })
  }
}
