import { useLocation } from 'react-router-dom'
import { useAnalogTools } from '../features/auth/useAnalogTools'
import { OverlayDialog } from '../features/workspace/components/Common'
import { keyLabel } from '../shared/keyboard'
import { shortcutsOf } from '../shared/shortcuts'
import { t } from '../shared/i18n'

/** The shortcuts of the page that is open, and those that work everywhere. */
export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const { pathname } = useLocation()
  const { analogTools } = useAnalogTools()
  return (
    <OverlayDialog title={t('Keyboard shortcuts')} onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="gap-x-8 sm:columns-2">
        {shortcutsOf(pathname, analogTools).map(({ title, keys }) => (
          <section key={title} className="mb-5 break-inside-avoid">
            <h3 className="mb-1 text-label font-semibold">{title}</h3>
            <dl>
              {keys.map(([key, effect]) => (
                <div
                  key={key}
                  className="flex items-baseline justify-between gap-4 border-b border-border py-1.5"
                >
                  <dt className="flex-shrink-0">
                    <kbd className="kbd">{keyLabel(key)}</kbd>
                  </dt>
                  <dd className="text-right text-text-muted">{effect}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="text-text-muted">
        {t(
          'A right-click on a photo, a project or the page shows what can be done with it. With Shift, the browser shows its own menu.'
        )}
      </p>
    </OverlayDialog>
  )
}
