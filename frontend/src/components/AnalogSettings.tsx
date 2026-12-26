import { useMutation } from '@tanstack/react-query'
import { useAnalogTools } from '../features/auth/useAnalogTools'
import { t } from '../shared/i18n'

/** Shows or hides the tools for scans of film, on all devices of the account. */
export default function AnalogSettings() {
  const { analogTools, changeAnalogTools } = useAnalogTools()
  const change = useMutation({ mutationFn: async (on: boolean) => changeAnalogTools?.(on) })
  if (!changeAnalogTools) return null
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">{t('Analog photography')}</h3>
      <label className="flex min-h-control max-w-sm items-center justify-between gap-3 text-body">
        {t('Show the tools for film')}
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={analogTools}
          disabled={change.isPending}
          onChange={(event) => change.mutate(event.target.checked)}
        />
      </label>
      <p className="field-hint">
        {t(
          'Develops scans of negatives and slides, and adds film and camera. Counts on all your devices. Developed photos stay as they are.'
        )}
      </p>
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
    </section>
  )
}
