import { useState } from 'react'
import ModalShell from '../../../components/modals/ModalShell'
import type { QuickFixGroupKey } from '../quickFixState'
import { t } from '../../../shared/i18n'
import { formatNumber } from '../../../shared/format'

const FORM_ID = 'paste-edits-form'
/** Chosen on purpose only, because every photo has its own. */
const FRAMING: ReadonlySet<QuickFixGroupKey> = new Set(['crop', 'geometry'])

/** Asks which of the copied edits other photos get. */
export function PasteEditsDialog({
  count,
  groups,
  onPaste,
  onClose,
}: {
  count: number
  /** The groups that were changed in the copied photo. */
  groups: { group: QuickFixGroupKey; title: string }[]
  onPaste: (groups: ReadonlySet<QuickFixGroupKey>) => void
  onClose: () => void
}) {
  const [chosen, setChosen] = useState<ReadonlySet<QuickFixGroupKey>>(() => {
    const usual = groups.filter(({ group }) => !FRAMING.has(group))
    // If there is nothing else, they are what somebody copied the edits for.
    return new Set((usual.length ? usual : groups).map(({ group }) => group))
  })
  const toggle = (group: QuickFixGroupKey) =>
    setChosen((now) => {
      const next = new Set(now)
      if (!next.delete(group)) next.add(group)
      return next
    })

  return (
    <ModalShell
      title={t('Paste some edits')}
      subtitle={count > 1 ? t('To {count} photos', { count: formatNumber(count) }) : undefined}
      onClose={onClose}
      formId={FORM_ID}
      primaryLabel={t('Paste')}
      primaryDisabled={!chosen.size}
    >
      <form
        id={FORM_ID}
        onSubmit={(event) => {
          event.preventDefault()
          if (!chosen.size) return
          onPaste(chosen)
          onClose()
        }}
      >
        <fieldset>
          <legend className="sr-only">{t('Edits to paste')}</legend>
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            {groups.map(({ group, title }) => (
              <label key={group} className="flex min-h-control items-center gap-2.5 text-body">
                <input
                  type="checkbox"
                  checked={chosen.has(group)}
                  onChange={() => toggle(group)}
                  className="accent-primary"
                />
                {title}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="field-hint mt-3">
          {t(
            'These are the edits of the copied photo. They replace the same edits of the selected photos, all others stay.'
          )}
        </p>
      </form>
    </ModalShell>
  )
}
