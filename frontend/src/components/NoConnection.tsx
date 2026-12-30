import EmptyState from './EmptyState'
import { CloudIcon } from '../shared/icons/CloudIcon'
import { t } from '../shared/i18n'

/** In place of content that waits for the network. It must never look as if there were none. */
export default function NoConnection({ inlineHint }: { inlineHint?: string }) {
  if (inlineHint) {
    return (
      <p role="status" className="shrink-0 text-footnote text-text-muted">
        <span className="font-semibold">{t('No connection')}</span>. {inlineHint}
      </p>
    )
  }
  return (
    <div role="status" className="m-auto">
      <EmptyState icon={<CloudIcon />} title={t('No connection')}>
        {t('Nothing is lost. This loads by itself as soon as the connection is back.')}
      </EmptyState>
    </div>
  )
}
