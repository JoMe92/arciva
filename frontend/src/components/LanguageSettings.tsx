import { useState } from 'react'
import { useImporting } from '../features/hub/importPhotos'
import { t } from '../shared/i18n'
import { chooseLanguage, LANGUAGE, LANGUAGES, type Language } from '../shared/language'
import { sendNow } from '../shared/saving/outbox'
import SegmentedChoice from './SegmentedChoice'

const OPTIONS = Object.entries(LANGUAGES).map(([value, label]) => ({
  value: value as Language,
  label,
}))

/** Language of the interface on this device. */
export default function LanguageSettings() {
  const importing = useImporting()
  const [problem, setProblem] = useState(false)
  const choose = async (language: Language) => {
    if (language === LANGUAGE) return
    // The page is loaded again, and nothing may be lost.
    if (importing || !(await sendNow())) return setProblem(true)
    chooseLanguage(language)
    window.location.reload()
  }
  return (
    <section className="space-y-3">
      <h3 className="text-[15px] font-semibold">{t('Language')}</h3>
      <SegmentedChoice
        label={t('Language')}
        name="language"
        options={OPTIONS}
        value={LANGUAGE}
        onChange={(language) => void choose(language)}
      />
      <p className="field-hint">
        {t('Counts on this device. German is not finished yet, so some texts are still in English.')}
      </p>
      {problem ? (
        <p role="alert" className="field-error">
          {t('Try again when all photos and changes are on the server.')}
        </p>
      ) : null}
    </section>
  )
}
