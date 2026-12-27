import ModalShell from '../../components/modals/ModalShell'
import { formatBytes } from '../../shared/format'
import { t } from '../../shared/i18n'
import { answerQuestion, useDataQuestion } from '../../shared/mobileData'
import { whyHeldBack } from './whyHeldBack'

/** Asks before something large crosses mobile data. Whoever waits for it called `askBefore`. */
export default function MobileDataQuestion() {
  const question = useDataQuestion()
  if (!question) return null
  const { bytes, reason } = question
  if (reason === 'choice')
    return (
      <ModalShell title={t('No mobile data')} onClose={() => answerQuestion(false)}>
        <p className="text-body">
          {t(
            'You have chosen to use no mobile data, so this waits for Wi-Fi. You can change that in the settings, under “This phone”.'
          )}
        </p>
      </ModalShell>
    )
  return (
    <ModalShell
      title={t('Use mobile data?')}
      onClose={() => answerQuestion(false)}
      onPrimary={() => answerQuestion(true)}
      primaryLabel={t('Use mobile data')}
    >
      <p className="text-body">
        {bytes
          ? t('This needs about {size} of mobile data.', { size: formatBytes(bytes) })
          : t('This needs mobile data. How much is not known.')}{' '}
        {whyHeldBack(reason, 'files')}
      </p>
    </ModalShell>
  )
}
