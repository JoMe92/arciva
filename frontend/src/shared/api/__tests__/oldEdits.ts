import { NEW_FIELDS } from '../newEdits'

/** These edits as Arciva 0.55 keeps them. It says nothing about what it leaves out. */
export function lost<T>(edits: T): T {
  const kept = structuredClone(edits)
  const remove = (value: any, [name, ...rest]: string[]) => {
    if (Array.isArray(value)) value.forEach((entry) => remove(entry, [name, ...rest]))
    else if (!value || typeof value !== 'object') return
    else if (rest.length) remove(value[name], rest)
    else delete value[name]
  }
  for (const field of NEW_FIELDS) remove(kept, field.split('.'))
  return kept
}

export const LOOK = { look: { name: 'Bright', strength: 1, adjustments: {} } }
/** One for each kind of edits that Arciva 0.55 does not know. */
export const NEW_KINDS: [string, object][] = [
  ['a look as a step', LOOK],
  ['lines for the perspective', { geometry: { vertical: 0, guides: { mode: 'both', lines: [] } } }],
  ['corners', { geometry: { corners: [] } }],
  ['grain like film', { grain: { amount: 0.4, profile: 'fine' } }],
  ['colors that were set aside', { blackWhite: { enabled: true, aside: { saturation: 0.4 } } }],
  ['a template of a layer', { layers: [{ id: 'l', preset: 'dodge', adjustments: {} }] }],
  [
    'colors that were set aside on a layer',
    { layers: [{ id: 'l', adjustments: { blackWhite: { aside: { vibrance: 1 } } } }] },
  ],
]
/** Everything else goes to every server. */
export const OLD_KINDS = {
  exposure: { exposure: 0.4 },
  crop: { rotation: 2 },
  grain: { amount: 0.4, size: 'fine', profile: null },
  geometry: { vertical: 0.2, corners: null },
  blackWhite: { enabled: true, red: 0.3 },
  layers: [{ id: 'l', name: 'Sky', adjustments: { exposure: { exposure: -1 } }, mask: [] }],
  look: null,
}
