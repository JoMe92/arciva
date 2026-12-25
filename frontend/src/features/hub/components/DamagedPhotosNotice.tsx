import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { matchPath, useLocation } from 'react-router-dom'
import ModalShell from '../../../components/modals/ModalShell'
import { PageNotice } from '../../../components/PageNotices'
import { reprocessAsset } from '../../../shared/api/assets'
import type { DamagedPhoto } from '../../../shared/api/processing'
import { expectChanges } from '../../../shared/hooks/useChanges'
import { describeWarnings, isBroken } from '../../workspace/photoFacts'
import { useDamagedPhotos } from '../damagedPhotos'
import { useImport } from '../importPhotos'
import { countLabel } from '../utils'
import { count, t } from '../../../shared/i18n'

const SHOWN_NAMES = 3

/** Those that matter on this page: a project only names its own. */
function useOnThisPage(photos: DamagedPhoto[]) {
  const { pathname } = useLocation()
  if (pathname === '/' || pathname === '/library') return photos
  const project = matchPath('/projects/:id', pathname)?.params.id
  return project ? photos.filter(({ projects }) => projects?.includes(project)) : []
}

/** Without a picture as well, but the file is just as it should be. */
const INTACT = ['TOO_LARGE', 'MAC_FILE', 'NOT_A_PHOTO']
/** For these, a look at the memory card changes nothing. */
const NO_LOSS = ['TOO_LARGE', 'MAC_FILE']
const hasNoneOf =
  (codes: string[]) =>
  ({ warnings = [] }: DamagedPhoto) =>
    !warnings.some((code) => codes.includes(code))

/** For example "2 photos damaged, 1 file cannot be shown". */
function describe(photos: DamagedPhoto[]) {
  const damaged = photos.filter(hasNoneOf(INTACT)).length
  const others = photos.length - damaged
  return [
    damaged ? t('{value} damaged', { value: countLabel(damaged) }) : '',
    others ? t('{value} cannot be shown', { value: count(others, '{n} file', '{n} files') }) : '',
  ]
    .filter(Boolean)
    .join(', ')
}

/** Names photos that arrived with a file that could not be read, and why. */
export default function DamagedPhotosNotice() {
  const { photos, waiting, close } = useDamagedPhotos()
  const importing = useImport()?.running ?? false
  const here = useOnThisPage(photos)
  const [open, setOpen] = useState(false)
  const closeList = useCallback(() => setOpen(false), [])
  // Photos that still wait may bring more news of this kind.
  if (importing || waiting || !here.length) return null
  const names = here.slice(0, SHOWN_NAMES).map(({ name }) => name)
  const more = here.length - names.length
  return (
    <>
      <PageNotice
        title={describe(here)}
        onClose={close}
        actions={
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="btn btn--secondary btn--compact"
          >
            {t('What is wrong?')}
          </button>
        }
      >
        <span className="break-words">
          {names.join(', ')}
          {more ? ` ${t('and {more} more', { more })}` : ''}.
          {here.some(hasNoneOf(NO_LOSS)) ? ` ${t('Do not erase the memory card yet.')}` : ''}
        </span>
      </PageNotice>
      {open
        ? createPortal(<DamagedPhotosDialog photos={here} onClose={closeList} />, document.body)
        : null}
    </>
  )
}

/** The news also names photos of which only a part is missing. */
const problemWith = ({ warnings = [] }: DamagedPhoto) => {
  const broken = isBroken({ metadataWarnings: warnings }) || !warnings.includes('INCOMPLETE_FILE')
  return describeWarnings(warnings, broken).join(' ')
}

function DamagedPhotosDialog({ photos, onClose }: { photos: DamagedPhoto[]; onClose: () => void }) {
  const queryClient = useQueryClient()
  const again = useMutation({
    mutationFn: async () => {
      for (const { asset_id } of photos) await reprocessAsset(asset_id)
    },
    onSuccess: onClose,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['processing-state'] })
      expectChanges()
    },
  })
  return (
    <ModalShell
      title={describe(photos)}
      onClose={onClose}
      primaryLabel={again.isPending ? t('Trying again…') : t('Try all again')}
      primaryDisabled={again.isPending}
      onPrimary={() => again.mutate()}
    >
      <div className="space-y-4">
        <p className="text-body">
          {photos.some(hasNoneOf(NO_LOSS))
            ? t(
                'All other photos are ready. If a photo looks right on the memory card or computer, keep it there and import it again.'
              )
            : t('All other photos are ready.')}
        </p>
        <ul className="divide-y divide-border rounded-card border border-border">
          {photos.map((photo) => (
            <li key={photo.asset_id} className="px-4 py-2">
              <p className="break-words text-body font-semibold">{photo.name}</p>
              <p className="text-footnote text-text-muted">{problemWith(photo)}</p>
            </li>
          ))}
        </ul>
        {again.error ? (
          <p role="alert" className="message message--danger">
            {again.error.message}
          </p>
        ) : null}
      </div>
    </ModalShell>
  )
}
