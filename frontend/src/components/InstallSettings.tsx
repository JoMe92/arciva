import { installApp, useCanInstall } from '../shared/installApp'
import { t } from '../shared/i18n'

/** Installs Arciva from the browser, also after "Not now". */
export default function InstallSettings() {
  if (!useCanInstall()) return null
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-headline">{t('Install Arciva')}</h3>
      <p className="field-hint">
        {t('Arciva gets its own icon and its own window, without the bars of the browser.')}
      </p>
      <button type="button" onClick={() => void installApp()} className="btn btn--secondary">
        {t('Install')}
      </button>
    </section>
  )
}
