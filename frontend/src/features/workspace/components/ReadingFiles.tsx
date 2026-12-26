import ProgressState from '../../../components/ProgressState'
import { count, t } from '../../../shared/i18n'
import { FolderIcon } from './icons'

export type Reading =
  | { by: 'page'; found: number; folder: string }
  /** The browser reads the folder and does not say how far it is. */
  | { by: 'browser' }
  /** The browser lets somebody choose a folder, and then asks whether the page may read it. */
  | { by: 'question' }
  /** The dialog of the system is open, in the desktop application. */
  | { by: 'window' }

const TITLES = {
  page: t('Reading the folder…'),
  browser: t('Waiting for the browser…'),
  question: t('Waiting for the browser…'),
  window: t('Waiting for the folder…'),
}

function Explanation({ by }: { by: Reading['by'] }) {
  if (by === 'window') return <p>{t('Choose it in the window that has opened.')}</p>
  if (by === 'page')
    return (
      <p>{t('Nothing is imported yet. Next, you see all folders and choose what you want.')}</p>
    )
  if (by === 'question')
    return (
      <>
        <p>{t('Choose a folder. The browser then asks whether this page may view the files.')}</p>
        <p>
          {t(
            'Agree to it: Arciva only looks for photos and videos in this folder, and nothing is imported before you say so.'
          )}
        </p>
      </>
    )
  return (
    <>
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
    </>
  )
}

/** Shows that a folder is being read, which can take minutes with thousands of photos. */
export default function ReadingFiles({ reading }: { reading: Reading }) {
  return (
    <ProgressState
      icon={<FolderIcon />}
      title={TITLES[reading.by]}
      bar={
        <div role="progressbar" aria-label={TITLES[reading.by]} className="progress-unknown my-1" />
      }
      facts={
        reading.by === 'page' ? (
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
      <div className="space-y-2 text-body text-text-muted">
        <Explanation by={reading.by} />
      </div>
    </ProgressState>
  )
}
