import { useId } from 'react'
import type { PhoneConsent } from '../../shared/api/ai'
import { t } from '../../shared/i18n'

const CHOICES: { value: PhoneConsent; label: string; hint: string }[] = [
  { value: 'no', label: t('No'), hint: t('Photos of the phone stay on your server.') },
  {
    value: 'photos',
    label: t('Yes, without screenshots and documents'),
    hint: t('They can show accounts, chats and codes. Arciva finds them on your server.'),
  },
  { value: 'yes', label: t('Yes, all'), hint: t('Also screenshots and documents.') },
]

/** Whether the AI may see the photos of a phone, and who that is. */
export default function ConsentChoice({
  company,
  value,
  onChange,
  disabled,
}: {
  /** Who receives the photos. */
  company: string
  value: PhoneConsent
  onChange: (value: PhoneConsent) => void
  disabled?: boolean
}) {
  const name = useId()
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-subhead">{t('May the AI look at photos of your phone?')}</legend>
      <p className="text-footnote text-text-muted">
        {t(
          'It then describes and rates them, and suggests which ones you could delete. A small version of each photo is sent to {company} and counts towards your plan.',
          { company }
        )}
      </p>
      {CHOICES.map((choice) => (
        <label
          key={choice.value}
          className="flex cursor-pointer gap-3 rounded-card border border-border p-3 has-checked:border-primary has-checked:bg-surface-subtle"
        >
          <input
            type="radio"
            name={name}
            className="mt-1 h-4 w-4 shrink-0 accent-primary"
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
          />
          <span className="min-w-0">
            <span className="block text-body">{choice.label}</span>
            <span className="block text-footnote text-text-muted">{choice.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
