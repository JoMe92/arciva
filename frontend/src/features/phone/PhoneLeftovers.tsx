import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import Disclosure from '../../components/Disclosure'
import ModalShell from '../../components/modals/ModalShell'
import { countPhotos } from '../../shared/countPhotos'
import { formatDate } from '../../shared/format'
import {
  dropChanges,
  lookAtGallery,
  type OddPhoto,
  type OtherLibrary,
  type WaitingChange,
  type WaitingFor,
} from '../../shared/library'
import { count, t } from '../../shared/i18n'
import { needsServer } from '../../shared/native'
import BringBackDialog from './BringBackDialog'
import OtherLibraryDialog from './OtherLibraryDialog'
import ReplacedDialog from './ReplacedDialog'
import { useLibraryAction, usePhoneLeftovers, usePhoneQuestions } from './usePhoneLibrary'

const SHOWN = 20

/** Those of photos that are gone or deleted are named with these photos. */
const REASONS: Partial<Record<WaitingFor, string>> = {
  connection: t('Sent with the next connection to your server.'),
  upload: t('Sent as soon as the photos are backed up.'),
  'project-gone': t('Their project was deleted. Add the photos to a project again to keep them.'),
  'not-in-project': t(
    'The photos were taken out of the project on the server. Add them again to keep them.'
  ),
  refused: t('Your server does not accept them.'),
  'server-old': t(
    'Your server is too old for these edits. They stay on this phone until Arciva is updated there.'
  ),
}
/** Nothing of these happens without the user. */
const STUCK: WaitingFor[] = ['project-gone', 'not-in-project', 'refused']

function Card({
  title,
  children,
  actions,
}: {
  title: string
  children: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 text-body"
    >
      <h2 className="text-subhead">{title}</h2>
      {children}
      {actions ? <div className="mt-auto flex flex-wrap gap-2">{actions}</div> : null}
    </section>
  )
}

/** Names of photos, for those who want to know which ones. */
function Names({ names }: { names: string[] }) {
  if (!names.length) return null
  return (
    <Disclosure bare title={t('Which photos')}>
      <ul className="space-y-1 break-words text-footnote">
        {names.slice(0, SHOWN).map((name, index) => (
          <li key={index}>{name}</li>
        ))}
        {names.length > SHOWN ? <li>{t('and {n} more', { n: names.length - SHOWN })}</li> : null}
      </ul>
    </Disclosure>
  )
}

const namesOf = (photos: OddPhoto[]) =>
  photos.map(({ name, taken }) =>
    [name ?? t('Photo'), taken && formatDate(taken)].filter(Boolean).join(', ')
  )
const changedOf = (photos: OddPhoto[]) => photos.filter(({ changed }) => changed)

function Waiting({ changes, onDrop }: { changes: WaitingChange[]; onDrop: Drop }) {
  const photosWith = (reason: string) =>
    new Set(changes.filter((change) => change.reason === reason).map(({ photo }) => photo)).size
  const stuck = useMemo(() => {
    const ids = new Set(changes.map(({ photo }) => photo))
    // One that is still sent for another project keeps all of them.
    for (const { photo, reason } of changes) if (!STUCK.includes(reason)) ids.delete(photo)
    return [...ids]
  }, [changes])
  const all = new Set(changes.map(({ photo }) => photo)).size
  return (
    <Card
      title={t('Changes that wait')}
      actions={
        stuck.length ? (
          <button
            type="button"
            className="btn btn--danger-plain"
            onClick={() => onDrop({ ids: stuck, changed: stuck.length, gone: false })}
          >
            {count(
              stuck.length,
              'Delete the changes of {n} photo…',
              'Delete the changes of {n} photos…'
            )}
          </button>
        ) : null
      }
    >
      <p>
        {count(
          all,
          'Your server does not have the stars or edits of {n} photo yet. “Free up space” leaves it on this phone.',
          'Your server does not have the stars or edits of {n} photos yet. “Free up space” leaves them on this phone.'
        )}
      </p>
      <ul className="space-y-1">
        {(Object.keys(REASONS) as WaitingFor[]).map((reason) => {
          const number = photosWith(reason)
          return number ? (
            <li key={reason}>
              {countPhotos(number)}: {REASONS[reason]}
            </li>
          ) : null
        })}
      </ul>
      <Names
        names={changes.map(({ name, title }) =>
          [name || t('Photo'), title].filter(Boolean).join(' · ')
        )}
      />
    </Card>
  )
}

type Dropped = { ids: string[]; changed: number; gone: boolean }
type Drop = (photos: Dropped) => void

/** Stars and edits that only this phone has are gone afterwards, so it asks. */
function DropDialog({ photos, onClose }: { photos: Dropped; onClose: () => void }) {
  const drop = useLibraryAction(() => dropChanges(photos.ids))
  return createPortal(
    <ModalShell
      title={photos.gone ? t('Remove from Arciva') : t('Delete changes')}
      subtitle={countPhotos(photos.ids.length)}
      onClose={onClose}
      closeDisabled={drop.isPending}
      danger
      primaryLabel={photos.gone ? t('Remove') : t('Delete')}
      primaryDisabled={drop.isPending}
      onPrimary={() => drop.mutate(undefined, { onSuccess: onClose })}
    >
      <div className="space-y-3 text-body">
        <p>
          {photos.changed
            ? count(
                photos.changed,
                'The stars and edits of {n} photo that only this phone has are deleted. This cannot be undone.',
                'The stars and edits of {n} photos that only this phone has are deleted. This cannot be undone.'
              )
            : t('None of them has stars or edits.')}
        </p>
        <p>
          {needsServer()
            ? t('The gallery of this phone stays as it is.')
            : t('The gallery of this phone and your server stay as they are.')}
        </p>
        {drop.error ? (
          <p role="alert" className="field-error">
            {drop.error.message}
          </p>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}

const drops = (photos: OddPhoto[], gone = false): Dropped => ({
  ids: (gone ? photos : changedOf(photos)).map(({ id }) => id),
  changed: changedOf(photos).length,
  gone,
})

function ChangedOnes({ photos }: { photos: OddPhoto[] }) {
  const { length } = changedOf(photos)
  if (!length) return null
  return (
    <p className="message">
      {count(
        length,
        '{n} of them has stars or edits that only this phone has.',
        '{n} of them have stars or edits that only this phone has.'
      )}
    </p>
  )
}

/** Photos of the phone that need a decision or an explanation. Nothing shows if there are none. */
export default function PhoneLeftovers() {
  const { data } = usePhoneLeftovers()
  const { data: questions } = usePhoneQuestions()
  const [dropping, setDropping] = useState<Dropped | null>(null)
  const [settling, setSettling] = useState(false)
  const [bringing, setBringing] = useState(false)
  const [library, setLibrary] = useState<OtherLibrary | null>(null)
  const look = useLibraryAction(lookAtGallery)
  const replaced = questions?.replaced ?? []
  const libraries = questions?.libraries ?? []
  const waiting = useMemo(() => {
    // There is nobody to send them to.
    if (needsServer()) return []
    const asked = new Set(questions?.replaced.map(({ id }) => id))
    return (data?.waiting ?? []).filter(({ photo, reason }) => REASONS[reason] && !asked.has(photo))
  }, [data, questions])
  const { gone = [], trashed = [], deleted = [], removed = [] } = data ?? {}
  // From the time with a server. Its trash cannot be reached now.
  const away = needsServer() ? [...trashed, ...deleted] : []
  const dropButton = (photos: OddPhoto[]) =>
    changedOf(photos).length ? (
      <button
        type="button"
        className="btn btn--danger-plain"
        onClick={() => setDropping(drops(photos))}
      >
        {t('Delete their changes…')}
      </button>
    ) : null
  const cards = [
    replaced.length ? (
      <Card
        key="replaced"
        title={t('Changed by another app')}
        actions={
          <button type="button" className="btn btn--secondary" onClick={() => setSettling(true)}>
            {t('Decide…')}
          </button>
        }
      >
        <p>
          {count(
            replaced.length,
            'Another app has saved {n} photo anew. Its stars and edits in Arciva wait for your answer.',
            'Another app has saved {n} photos anew. Their stars and edits in Arciva wait for your answer.'
          )}
        </p>
      </Card>
    ) : null,
    waiting.length ? <Waiting key="waiting" changes={waiting} onDrop={setDropping} /> : null,
    gone.length ? (
      <Card
        key="gone"
        title={t('Photos that are gone')}
        actions={
          <>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={look.isPending}
              onClick={() => look.mutate()}
            >
              {look.isPending ? t('Looking…') : t('Look again')}
            </button>
            <button
              type="button"
              className="btn btn--danger-plain"
              onClick={() => setDropping(drops(gone, true))}
            >
              {t('Remove from Arciva…')}
            </button>
          </>
        }
      >
        <p>
          {needsServer()
            ? count(
                gone.length,
                '{n} photo is not in the gallery any more. If it comes back, Arciva still knows its stars and edits.',
                '{n} photos are not in the gallery any more. If they come back, Arciva still knows their stars and edits.'
              )
            : count(
                gone.length,
                '{n} photo is not in the gallery any more, and your server never got it. If it comes back, Arciva still knows its stars and edits.',
                '{n} photos are not in the gallery any more, and your server never got them. If they come back, Arciva still knows their stars and edits.'
              )}
        </p>
        <ChangedOnes photos={gone} />
        <Names names={namesOf(gone)} />
      </Card>
    ) : null,
    removed.length ? (
      <Card
        key="removed"
        title={t('Removed from Arciva')}
        actions={
          <button type="button" className="btn btn--secondary" onClick={() => setBringing(true)}>
            {t('Bring back…')}
          </button>
        }
      >
        <p>
          {count(
            removed.length,
            'You have removed {n} photo from Arciva. It is still in the gallery of this phone, and Arciva keeps its stars and edits.',
            'You have removed {n} photos from Arciva. They are still in the gallery of this phone, and Arciva keeps their stars and edits.'
          )}
        </p>
      </Card>
    ) : null,
    away.length ? (
      <Card key="away" title={t('Deleted in Arciva')}>
        <p>
          {count(
            away.length,
            '{n} photo was deleted in Arciva while this phone was connected with a server, so it is not shown here. It is still in the gallery of this phone.',
            '{n} photos were deleted in Arciva while this phone was connected with a server, so they are not shown here. They are still in the gallery of this phone.'
          )}
        </p>
        <Names names={namesOf(away)} />
      </Card>
    ) : null,
    trashed.length && !away.length ? (
      <Card
        key="trashed"
        title={t('In the trash of Arciva')}
        actions={
          <>
            <Link to="/trash" className="btn btn--secondary">
              {t('Open the trash')}
            </Link>
            {dropButton(trashed)}
          </>
        }
      >
        <p>
          {count(
            trashed.length,
            '{n} photo of this phone is in the trash of your server, so it is not backed up. Restore it there to have it again.',
            '{n} photos of this phone are in the trash of your server, so they are not backed up. Restore them there to have them again.'
          )}
        </p>
        <ChangedOnes photos={trashed} />
        <Names names={namesOf(trashed)} />
      </Card>
    ) : null,
    deleted.length && !away.length ? (
      <Card key="deleted" title={t('Deleted in Arciva')} actions={dropButton(deleted)}>
        <p>
          {count(
            deleted.length,
            '{n} photo of this phone was deleted in Arciva, so it is not backed up again. To have it back, open a project and choose it under “Import photos”.',
            '{n} photos of this phone were deleted in Arciva, so they are not backed up again. To have one back, open a project and choose it under “Import photos”.'
          )}
        </p>
        <ChangedOnes photos={deleted} />
        <Names names={namesOf(deleted)} />
      </Card>
    ) : null,
    ...libraries.map((other) => (
      <Card
        key={other.scope}
        title={other.server ? t('Photos of another server') : t('Photos of this phone')}
        actions={
          <button type="button" className="btn btn--secondary" onClick={() => setLibrary(other)}>
            {other.apart ? t('Take over…') : t('Decide…')}
          </button>
        }
      >
        <p>
          {other.server
            ? count(
                other.photos,
                'Arciva has {n} photo from the time with another server. It is locked.',
                'Arciva has {n} photos from the time with another server. They are locked.'
              )
            : count(
                other.photos,
                'Arciva has {n} photo from the time without an account. Nothing of it goes to the server.',
                'Arciva has {n} photos from the time without an account. Nothing of them goes to the server.'
              )}
        </p>
      </Card>
    )),
  ].filter(Boolean)
  return (
    <>
      {cards.length ? <div className="grid gap-3 lg:grid-cols-2">{cards}</div> : null}
      {/* Also without any card. The answer can take the last one away before its dialog has closed. */}
      {dropping ? <DropDialog photos={dropping} onClose={() => setDropping(null)} /> : null}
      {settling && replaced.length ? (
        <ReplacedDialog photos={replaced} onClose={() => setSettling(false)} />
      ) : null}
      {bringing && removed.length ? (
        <BringBackDialog photos={removed} onClose={() => setBringing(false)} />
      ) : null}
      {library ? <OtherLibraryDialog library={library} onClose={() => setLibrary(null)} /> : null}
    </>
  )
}
