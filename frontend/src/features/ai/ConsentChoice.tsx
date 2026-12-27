import { useId } from 'react'
import OptionCards, { type OptionCard } from '../../components/OptionCards'
import type { PhoneConsent } from '../../shared/api/ai'
import { t } from '../../shared/i18n'

const CHOICES: OptionCard<PhoneConsent>[] = [
  {
    value: 'no',
    title: t('No'),
    text: t(
      'Photos of the phone and their descriptions stay on your server. If you ask the assistant for photos, it still sees file names, dates, camera, size, your stars and projects.'
    ),
  },
  {
    value: 'photos',
    title: t('Yes, without screenshots and documents'),
    text: t('They can show accounts, chats and codes. Arciva finds them on your server.'),
  },
  { value: 'yes', title: t('Yes, all'), text: t('Also screenshots and documents.') },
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
    <div className="space-y-2">
      <p className="text-footnote text-text-muted">
        {t(
          'The AI can describe and rate the photos of your phone, and suggest which ones you could delete. A small version of each photo is then sent to {company} and counts towards your plan.',
          { company }
        )}
      </p>
      <OptionCards
        legend={t('May the AI look at photos of your phone?')}
        name={name}
        options={CHOICES}
        value={value}
        disabled={disabled}
        onChange={onChange}
      />
    </div>
  )
}
