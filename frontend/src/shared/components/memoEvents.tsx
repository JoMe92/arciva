import { memo, useLayoutEffect, useState, type ComponentType } from 'react'

/** Functions that are only called when something happens, never to draw. */
const EVENT = /^(on|set|clear)[A-Z]/
/** Props can hold objects with events, such as `photoActions.stack.onStack`. */
const DEPTH = 3

type Values = Record<string, unknown>
type Kept = { given: unknown; parts?: Record<string, Kept>; event?: boolean; events?: boolean }

const isPlain = (value: unknown): value is Values =>
  typeof value === 'object' &&
  value !== null &&
  !('$$typeof' in value) &&
  Object.getPrototypeOf(value) === Object.prototype

/** Hands on the same props as before, as long as only their events are other functions. */
function createKeeper() {
  let latest: Values = {}
  let before: Kept | undefined

  const newest = (path: string[]) =>
    path.reduce<unknown>((value, name) => (value as Values | undefined)?.[name], latest)

  const keep = (value: unknown, path: string[], old?: Kept): Kept => {
    if (typeof value === 'function' && EVENT.test(path.at(-1) ?? '')) {
      if (old?.event) return old
      const call = (...args: unknown[]) =>
        (newest(path) as ((...args: unknown[]) => unknown) | undefined)?.(...args)
      return { given: call, event: true, events: true }
    }
    if (!isPlain(value) || path.length > DEPTH) {
      return old && !old.parts && Object.is(old.given, value) ? old : { given: value }
    }
    const names = Object.keys(value)
    const parts = Object.fromEntries(
      names.map((name) => [name, keep(value[name], [...path, name], old?.parts?.[name])])
    )
    const same =
      old?.parts &&
      Object.keys(old.parts).length === names.length &&
      names.every((name) => old.parts?.[name] === parts[name])
    if (same) return old
    const events = names.some((name) => parts[name].events)
    const given = events
      ? Object.fromEntries(names.map((name) => [name, parts[name].given]))
      : value
    return { given, parts, events }
  }

  return {
    keep: (props: Values) => {
      before = keep(props, [], before)
      return before.given as Values
    },
    setLatest: (props: Values) => {
      latest = props
    },
  }
}

/**
 * Like `memo`, but new functions for `on…`, `set…` and `clear…` do not draw it again. What they do
 * is still what the newest ones would. For parts of a page whose events are written in place.
 */
export function memoEvents<Props extends object>(Component: ComponentType<Props>) {
  const Inner = memo(Component) as unknown as ComponentType<Props>
  return function MemoEvents(props: Props) {
    const [keeper] = useState(createKeeper)
    useLayoutEffect(() => keeper.setLatest(props as Values))
    return <Inner {...(keeper.keep(props as Values) as Props)} />
  }
}
