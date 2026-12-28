import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ImageHubAssetFilters } from '../../../shared/api/hub'
import { deleteAlbum, saveAlbum, type SmartAlbum } from '../../../shared/api/smartAlbums'
import { ALBUMS_KEY } from '../utils'
import DeleteQuestion from '../../../components/DeleteQuestion'
import { t } from '../../../shared/i18n'

/**
 * Saved filters: opens them, and asks for the name of a new one. The button for that is with
 * the filters that are set, so that no row comes and goes while somebody types.
 */
export default function SmartAlbums({
  albums,
  active,
  filters,
  naming,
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
  onNaming: (naming: boolean) => void
  /** Undefined closes the open album. */
  onOpen: (album?: SmartAlbum) => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ALBUMS_KEY })
  const save = useMutation({
    mutationFn: saveAlbum,
    onSuccess: () => {
      setName('')
      onNaming(false)
      return refresh()
    },
  })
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
  const trimmed = name.trim()
  const asksName = naming && !active && Boolean(filters)
  const failed = save.error ?? remove.error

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
        <form
          className="flex w-full items-center gap-2 lg:w-auto"
          onSubmit={(event) => {
            event.preventDefault()
            if (trimmed && filters) save.mutate({ name: trimmed, filters })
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
            className="field min-w-0 flex-1 lg:w-56"
          />
          <button
            type="button"
            onClick={() => {
              setName('')
              save.reset()
              onNaming(false)
            }}
            className="btn btn--plain btn--compact"
          >
            {t('Cancel')}
          </button>
          <button
            type="submit"
            disabled={!trimmed || save.isPending}
            className="btn btn--secondary btn--compact"
          >
            {albums.some((album) => album.name === trimmed) ? t('Replace') : t('Save')}
          </button>
        </form>
      ) : null}
      {failed ? (
        <p role="alert" className="field-error w-full">
          {t('The album could not be changed. {message}', { message: failed.message })}
        </p>
      ) : null}
    </div>
  )
}
