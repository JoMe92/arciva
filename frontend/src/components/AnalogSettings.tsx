import { useMutation } from '@tanstack/react-query'
import { useAnalogTools } from '../features/auth/useAnalogTools'
import { t } from '../shared/i18n'
import Section from './Section'
import SwitchRow from './SwitchRow'

/** Shows or hides the tools for scans of film, on all devices of the account. */
export default function AnalogSettings() {
  const { analogTools, changeAnalogTools } = useAnalogTools()
  const change = useMutation({ mutationFn: async (on: boolean) => changeAnalogTools?.(on) })
  if (!changeAnalogTools) return null
  return (
    <Section
      title={t('Analog photography')}
      hint={t(
        'Develops scans of negatives and slides, and adds film and camera. Counts on all your devices. Developed photos stay as they are.'
      )}
    >
      <SwitchRow
        label={t('Show the tools for film')}
        error={change.error?.message}
        checked={analogTools}
        disabled={change.isPending}
        onChange={(on) => change.mutate(on)}
      />
    </Section>
  )
}
