import ModalShell from '../../components/modals/ModalShell'
import { formatBytes } from '../../shared/formatBytes'
import { t } from '../../shared/i18n'
import { answerQuestion, useDataQuestion } from '../../shared/mobileData'
import { whyHeldBack } from './whyHeldBack'

/** Asks before something large crosses mobile data. Whoever waits for it called `askBefore`. */
export default function MobileDataQuestion() {
  const question = useDataQuestion()
  if (!question) return null
  const { bytes, reason } = question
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
        {whyHeldBack(reason)}
      </p>
    </ModalShell>
  )
}
