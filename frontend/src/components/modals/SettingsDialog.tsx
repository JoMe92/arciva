import { lazy, Suspense, type ComponentProps } from 'react'

const GeneralSettingsDialog = lazy(() => import('./GeneralSettingsDialog'))

type Props = Pick<ComponentProps<typeof GeneralSettingsDialog>, 'section' | 'onClose'>

/** The settings, whose many pages are only loaded when somebody opens them. */
export default function SettingsDialog(props: Props) {
  return (
    <Suspense fallback={null}>
      <GeneralSettingsDialog open {...props} />
    </Suspense>
  )
}
