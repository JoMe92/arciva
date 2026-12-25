import type { ReactNode } from 'react'
import type { InspectorField } from '../types'
import { t, inSentence } from '../../../shared/i18n'

/** Facts that open a dialog, by their label. */
export function withChanges(
  facts: InspectorField[],
  changes: Record<string, (() => void) | undefined>
): { label: string; value: ReactNode }[] {
  return facts.map((fact) => {
    const change = changes[fact.label]
    if (!change) return fact
    return {
      ...fact,
      value: (
        <button
          type="button"
          onClick={change}
          aria-label={t('Change {label}: {value}', {
            label: inSentence(fact.label),
            value: fact.value,
          })}
          className="-my-2 min-h-9 py-2 text-right underline decoration-dotted underline-offset-4 hover:decoration-solid pointer-coarse:-my-3 pointer-coarse:min-h-11"
        >
          {fact.value}
        </button>
      ),
    }
  })
}
