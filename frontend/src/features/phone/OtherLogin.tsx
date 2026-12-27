import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation } from '@tanstack/react-query'
import Field from '../../components/Field'
import ModalShell from '../../components/modals/ModalShell'
import OptionCards from '../../components/OptionCards'
import { countPhotos } from '../../shared/countPhotos'
import { librariesOf, type OtherLibrary } from '../../shared/library'
import { count, t } from '../../shared/i18n'
import OtherLibraryDialog from './OtherLibraryDialog'

/**
 * The way to photos from the time with another email. It is always here and says nothing about
 * this phone: somebody else may have used it.
 */
export default function OtherLogin() {
  const [asking, setAsking] = useState(false)
  const [found, setFound] = useState<{ library: OtherLibrary; email: string } | null>(null)
  return (
    <>
      <div>
        <button type="button" className="btn btn--plain" onClick={() => setAsking(true)}>
          {t('Take over photos of another login…')}
        </button>
      </div>
      {asking ? (
        <EmailDialog
          onClose={() => setAsking(false)}
          onFound={(library, email) => {
            setAsking(false)
            setFound({ library, email })
          }}
        />
      ) : null}
      {found ? <OtherLibraryDialog {...found} onClose={() => setFound(null)} /> : null}
    </>
  )
}

function EmailDialog({
  onClose,
  onFound,
}: {
  onClose: () => void
  onFound: (library: OtherLibrary, email: string) => void
}) {
  const [email, setEmail] = useState('')
  const search = useMutation({
    mutationFn: librariesOf,
    onSuccess: (libraries, searched) => {
      if (libraries.length === 1) onFound(libraries[0], searched)
      else setChosen(libraries[0]?.scope ?? null)
    },
  })
  const [chosen, setChosen] = useState<string | null>(null)
  const found = search.data ?? []
  const nothing = search.data?.length === 0
  return createPortal(
    <ModalShell
      title={t('Photos of another login')}
      onClose={onClose}
      footerRight={
        <>
          <button type="button" onClick={onClose} className="btn btn--secondary">
            {t('Cancel')}
          </button>
          <button
            type="submit"
            form="other-login"
            disabled={!email.trim() || search.isPending}
            className="btn btn--primary"
          >
            {t('Continue')}
          </button>
        </>
      }
    >
      <form
        id="other-login"
        className="space-y-3 text-body"
        onSubmit={(event) => {
          event.preventDefault()
          const library = found.find(({ scope }) => scope === chosen)
          if (library) onFound(library, email)
          else search.mutate(email)
        }}
      >
        <p>
          {t(
            'Did you use Arciva on this phone with another email before you changed the server? Enter it to take over the projects, stars and edits of that time.'
          )}
        </p>
        <Field
          label={t('Email of the other login')}
          error={
            nothing
              ? t('There is nothing to take over for this email.')
              : (search.error?.message ?? undefined)
          }
        >
          {(field) => (
            <input
              {...field}
              type="email"
              autoComplete="off"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                search.reset()
              }}
            />
          )}
        </Field>
        {found.length > 1 ? (
          <OptionCards
            legend={t('This login had photos with several servers. Which ones?')}
            name="library"
            options={found.map(({ scope, photos, changed }) => ({
              value: scope,
              title: countPhotos(photos),
              text: count(changed, '{n} with stars or edits', '{n} with stars or edits'),
            }))}
            value={chosen}
            onChange={setChosen}
          />
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
