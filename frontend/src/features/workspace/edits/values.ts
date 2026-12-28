/** What the modules of the edits need to read and compare values. */

export function sanitizeNumber(value: unknown, defaultValue: number): number {
  return typeof value === 'number' && !isNaN(value) ? value : defaultValue
}

export function sanitizeBoolean(value: unknown, defaultValue: boolean): boolean {
  return typeof value === 'boolean' ? value : defaultValue
}

/** The numbers of `defaults`, with those that `data` has. */
export function withNumbers<T extends object>(data: unknown, defaults: T): T {
  const given = (data ?? {}) as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [
      key,
      typeof value === 'number' ? sanitizeNumber(given[key], value) : value,
    ])
  ) as T
}

export const eachPart = <K extends string, V>(
  parts: Record<K, V>,
  change: (value: V, key: K) => V
) =>
  Object.fromEntries(
    Object.entries(parts).map(([key, value]) => [key, change(value as V, key as K)])
  ) as Record<K, V>

export function deepEqual(a: any, b: any): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
