import { useState } from 'react'
import { useImporting } from '../features/hub/importPhotos'
import { t } from '../shared/i18n'
import {
  chooseLanguage,
  chosenLanguage,
  LANGUAGE,
  languageOfDevice,
  LANGUAGES,
  type Language,
} from '../shared/language'
import { sendNow } from '../shared/saving/outbox'
import Section from './Section'
import SegmentedChoice from './SegmentedChoice'

const OPTIONS: { value: Language | 'device'; label: string }[] = [
  { value: 'device', label: t('Automatic') },
  ...Object.entries(LANGUAGES).map(([value, label]) => ({ value: value as Language, label })),
]

/** Language of the interface on this device. */
export default function LanguageSettings({ disabled = false }: { disabled?: boolean }) {
  const importing = useImporting()
  const [problem, setProblem] = useState(false)
  const [, again] = useState(0)
  const chosen = chosenLanguage() ?? 'device'
  const choose = async (wanted: Language | 'device') => {
    if (wanted === chosen) return
    const language = wanted === 'device' ? null : wanted
    if ((language ?? languageOfDevice()) === LANGUAGE) {
      chooseLanguage(language)
      return again((count) => count + 1)
    }
    // The page is loaded again, and nothing may be lost.
    if (importing || !(await sendNow())) return setProblem(true)
    chooseLanguage(language)
    window.location.reload()
  }
  return (
    <Section
      title={t('Language')}
      hint={t('Counts on this device. “Automatic” follows the browser.')}
    >
      <SegmentedChoice
        label={t('Language')}
        name="language"
        disabled={disabled}
        options={OPTIONS}
        value={chosen}
        onChange={(language) => void choose(language)}
      />
      {problem ? (
        <p role="alert" className="field-error">
          {t('Try again when all photos and changes are on the server.')}
        </p>
      ) : null}
    </Section>
  )
}
