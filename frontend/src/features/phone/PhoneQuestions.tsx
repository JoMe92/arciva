import { useState } from 'react'
import { PageNotice } from '../../components/PageNotices'
import { count, t } from '../../shared/i18n'
import OtherLibraryDialog from './OtherLibraryDialog'
import ReplacedDialog from './ReplacedDialog'
import { usePhoneQuestions } from './usePhoneLibrary'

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
