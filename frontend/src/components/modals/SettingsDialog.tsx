import { Suspense, type ComponentProps } from 'react'
import { t } from '../../shared/i18n'
import { lazyFile } from '../lazyFile'
import DialogWaits from './DialogWaits'
import type Dialog from './GeneralSettingsDialog'

type DialogProps = ComponentProps<typeof Dialog>

const GeneralSettingsDialog = lazyFile<DialogProps>(
  () => import('./GeneralSettingsDialog'),
  ({ onClose }) => <DialogWaits title={t('Settings')} onClose={onClose} />
)

type Props = Pick<DialogProps, 'section' | 'onClose'>

/** The settings, whose many pages are only loaded when somebody opens them. */
export default function SettingsDialog(props: Props) {
  return (
    <Suspense fallback={null}>
      <GeneralSettingsDialog open {...props} />
    </Suspense>
  )
}
