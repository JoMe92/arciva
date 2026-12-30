import { useLayoutEffect, useState } from 'react'
import NoticeBar from '../../components/NoticeBar'
import { onDownloadMessage, type DownloadMessage } from '../../shared/downloads'
import { t } from '../../shared/i18n'
import { useDataQuestion } from '../../shared/mobileData'
import { useTopDialog } from '../../shared/openDialogs'

/** Downloads can outlive the dialog that started them. Keep each failed file until dismissed. */
export default function DownloadNotice() {
  const [messages, setMessages] = useState<DownloadMessage[]>([])
  const dialog = useTopDialog()
  const asking = useDataQuestion()
  useLayoutEffect(
    () =>
      onDownloadMessage((next) =>
        setMessages((earlier) => {
          if (!next && !earlier.length) return earlier
          const pending = earlier.filter((message) => message.failed)
          return next ? [...pending, next] : pending
        })
      ),
    []
  )

  const notice = messages[0]
  if (!notice || asking || dialog?.question) return null
  return (
    <NoticeBar
      notice={notice}
      panel={dialog?.panel.current}
      onClose={() => setMessages((earlier) => earlier.slice(1))}
      actionLabel={t('Try again')}
      onUndo={notice.retry}
    />
  )
}
