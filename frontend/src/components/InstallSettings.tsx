import Section from './Section'
import { installApp, useCanInstall } from '../shared/installApp'
import { t } from '../shared/i18n'

/** Installs Arciva from the browser, also after "Not now". */
export default function InstallSettings() {
  if (!useCanInstall()) return null
  return (
    <Section
      title={t('Install Arciva')}
      hint={t('Arciva gets its own icon and its own window, without the bars of the browser.')}
    >
      <button type="button" onClick={() => void installApp()} className="btn btn--secondary">
        {t('Install')}
      </button>
    </Section>
  )
}
