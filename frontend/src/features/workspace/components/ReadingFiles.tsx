import ProgressState from '../../../components/ProgressState'
import { count, t } from '../../../shared/i18n'
import { FolderIcon } from './icons'

export type Reading =
  | { by: 'page'; found: number; folder: string }
  /** The browser reads the folder and does not say how far it is. */
  | { by: 'browser' }

/** Shows that a folder is being read, which can take minutes with thousands of photos. */
export default function ReadingFiles({ reading }: { reading: Reading }) {
  const byPage = reading.by === 'page'
  return (
    <ProgressState
      icon={<FolderIcon />}
      title={byPage ? t('Reading the folder…') : t('Waiting for the browser…')}
      bar={
        <div
          role="progressbar"
          aria-label={t('Reading the folder')}
          className="progress-unknown my-1"
        />
      }
      facts={
        byPage ? (
          <>
            <span className="flex-shrink-0">
              {count(reading.found, '{n} file found', '{n} files found')}
            </span>
            <span className="min-w-0 truncate" title={reading.folder}>
              {reading.folder}
            </span>
          </>
        ) : null
      }
    >
      {byPage ? (
        <p className="text-body text-text-muted">
          {t('Nothing is imported yet. Next, you see all folders and choose what you want.')}
        </p>
      ) : (
        <div className="space-y-2 text-body text-text-muted">
          <p>
            {t(
              'Once you have chosen a folder, the browser looks at every file in it. With thousands of photos, this can take a minute or more.'
            )}
          </p>
          <p>
            {t(
              'It then asks whether to upload the files. Agree to it: Arciva still shows you all folders first, and nothing is imported before you say so.'
            )}
          </p>
          <p>{t('Quicker, and without that question: drop the folder onto this window.')}</p>
        </div>
      )}
    </ProgressState>
  )
}
