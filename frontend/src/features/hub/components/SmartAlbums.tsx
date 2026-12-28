import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ImageHubAssetFilters } from '../../../shared/api/hub'
import { deleteAlbum, saveAlbum, type SmartAlbum } from '../../../shared/api/smartAlbums'
import { ALBUMS_KEY } from '../utils'
import DeleteQuestion from '../../../components/DeleteQuestion'
import { t } from '../../../shared/i18n'

/** Asks for the name of a new album with the filters that are set. */
export function AlbumNameForm({
  albums,
  filters,
  onClose,
}: {
  albums: SmartAlbum[]
  filters: ImageHubAssetFilters
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const save = useMutation({
    mutationFn: saveAlbum,
    onSuccess: () => {
      onClose()
      return queryClient.invalidateQueries({ queryKey: ALBUMS_KEY })
    },
  })
  const trimmed = name.trim()
  return (
    <form
      className="flex w-full flex-wrap items-center gap-2 lg:w-auto"
      onSubmit={(event) => {
        event.preventDefault()
        if (trimmed) save.mutate({ name: trimmed, filters })
      }}
    >
      <input
        autoFocus
        aria-label={t('Name of the album')}
        placeholder={t('Name of the album')}
        value={name}
        maxLength={60}
        autoComplete="off"
        enterKeyHint="done"
        onChange={(event) => setName(event.target.value)}
        className="field min-w-0 flex-1 lg:min-h-control-compact lg:w-56 lg:py-1"
      />
      <button type="button" onClick={onClose} className="btn btn--plain btn--compact">
        {t('Cancel')}
      </button>
      <button
        type="submit"
        disabled={!trimmed || save.isPending}
        className="btn btn--secondary btn--compact"
      >
        {albums.some((album) => album.name === trimmed) ? t('Replace') : t('Save')}
      </button>
      {save.error ? (
        <p role="alert" className="field-error w-full">
          {t('The album could not be changed. {message}', { message: save.error.message })}
        </p>
      ) : null}
    </form>
  )
}

/**
 * Saved filters: opens them, and asks for the name of a new one. The button for that is with
 * the filters that are set, so that no row comes and goes while somebody types.
 */
export default function SmartAlbums({
  albums,
  active,
  filters,
  naming,
  formElsewhere = false,
  onNaming,
  onOpen,
}: {
  albums: SmartAlbum[]
  /** The album with exactly the filters that are set. */
  active?: SmartAlbum
  /** What can be saved. Nothing while no filter is set. */
  filters?: ImageHubAssetFilters
  /** Whether the user is just giving a name. */
  naming: boolean
  /** `AlbumNameForm` stands in place of the button that asked for it. */
  formElsewhere?: boolean
  onNaming: (naming: boolean) => void
  /** Undefined closes the open album. */
  onOpen: (album?: SmartAlbum) => void
}) {
  const queryClient = useQueryClient()
  const [deleting, setDeleting] = useState<string | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ALBUMS_KEY })
  const remove = useMutation({
    mutationFn: deleteAlbum,
    onSuccess: refresh,
    onSettled: () => setDeleting(null),
  })
  useEffect(() => {
    // Otherwise the question for a name would be back with the next filter.
    if (naming && (!filters || active)) onNaming(false)
  }, [naming, filters, active, onNaming])
  const asking = Boolean(active && deleting === active.id)
  const asksName = naming && !formElsewhere && !active && Boolean(filters)
  const failed = remove.error

  if (!albums.length && !asksName && !failed) return null
  return (
    <div
      // One row on a phone, however many there are. Saving and deleting need the whole width.
      className={`flex w-full flex-shrink-0 items-center gap-2 ${!asksName && !asking && !failed ? 'overflow-x-auto [scrollbar-width:none] lg:flex-wrap' : 'flex-wrap'}`}
    >
      {albums.length ? (
        <div role="group" aria-label={t('Albums')} className="contents">
          {albums.map((album) => (
            <button
              key={album.id}
              type="button"
              aria-pressed={album.id === active?.id}
              onClick={() => onOpen(album.id === active?.id ? undefined : album)}
              className="chip max-w-60 flex-shrink-0"
            >
              <span className="truncate">{album.name}</span>
            </button>
          ))}
        </div>
      ) : null}
      {active ? (
        asking ? (
          <DeleteQuestion
            deleteLabel={t('Delete album')}
            deleteName={t('Delete “{name}”', { name: active.name })}
            busy={remove.isPending}
            onDelete={() => remove.mutate(active.id)}
            onKeep={() => setDeleting(null)}
            className="w-full"
          >
            {t('The album “{name}” will be deleted for good. Its photos stay.', {
              name: active.name,
            })}
          </DeleteQuestion>
        ) : (
          <button
            type="button"
            title={t('The photos stay')}
            onClick={() => setDeleting(active.id)}
            className="btn btn--danger-plain btn--compact"
          >
            {t('Delete album')}
          </button>
        )
      ) : asksName ? (
        <AlbumNameForm albums={albums} filters={filters!} onClose={() => onNaming(false)} />
      ) : null}
      {failed ? (
        <p role="alert" className="field-error w-full">
          {t('The album could not be changed. {message}', { message: failed.message })}
        </p>
      ) : null}
    </div>
  )
}
