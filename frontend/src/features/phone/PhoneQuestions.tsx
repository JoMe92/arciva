import { useState } from 'react'
import { PageNotice } from '../../components/PageNotices'
import { count, t } from '../../shared/i18n'
import OtherLibraryDialog from './OtherLibraryDialog'
import ReplacedDialog from './ReplacedDialog'
import { useEditsState, useLater, useSaveEdits } from './useEditsFile'
import { usePhoneQuestions } from './usePhoneLibrary'

/** At the first edit without a server, and later from time to time. */
function OnlyCopy() {
  const { data } = useEditsState()
  const save = useSaveEdits()
  const later = useLater()
  if (!data?.remind) return null
  return (
    <PageNotice
      title={t('Your stars and edits are only on this phone')}
      onClose={later}
      actions={
        <button
          type="button"
          disabled={save.isPending}
          onClick={() => save.mutate()}
          className="btn btn--secondary btn--compact"
        >
          {save.isPending ? t('Saving…') : t('Save as a file…')}
        </button>
      }
    >
      {save.error
        ? save.error.message
        : data.saved
          ? t('There are new ones since the last file. If the phone is lost, so are they.')
          : t('If it is lost, so are they. “This phone” can also save them later.')}
    </PageNotice>
  )
}

/** News of the local library that wait for an answer. "This phone" asks them as well. */
export default function PhoneQuestions() {
  const { data } = usePhoneQuestions()
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const [open, setOpen] = useState<string | null>(null)
  const hide = (key: string) => setHidden((keys) => new Set(keys).add(key))
  const answer = (key: string) => (
    <button type="button" onClick={() => setOpen(key)} className="btn btn--secondary btn--compact">
      {t('Decide…')}
    </button>
  )
  const library = data?.libraries.find(({ apart }) => !apart)
  const replaced = data?.replaced ?? []
  return (
    <>
      <OnlyCopy />
      {library && !hidden.has('library') ? (
        <PageNotice
          title={
            library.server
              ? t('This phone has photos of another server')
              : t('This phone has projects without an account')
          }
          onClose={() => hide('library')}
          actions={answer('library')}
        >
          {library.server
            ? t('Take over their projects, stars and edits, or begin empty.')
            : t('Nothing of them goes to the server until you decide.')}
        </PageNotice>
      ) : null}
      {replaced.length && !hidden.has('replaced') ? (
        <PageNotice
          title={count(
            replaced.length,
            'Another app has changed a photo',
            'Another app has changed {n} photos'
          )}
          onClose={() => hide('replaced')}
          actions={answer('replaced')}
        >
          {t('What happens with the edits in Arciva?')}
        </PageNotice>
      ) : null}
      {open === 'library' && library ? (
        <OtherLibraryDialog library={library} onClose={() => setOpen(null)} />
      ) : null}
      {open === 'replaced' && replaced.length ? (
        <ReplacedDialog photos={replaced} onClose={() => setOpen(null)} />
      ) : null}
    </>
  )
}
