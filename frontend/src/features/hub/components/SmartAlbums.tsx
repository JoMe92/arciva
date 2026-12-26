import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ImageHubAssetFilters } from '../../../shared/api/hub'
import { deleteAlbum, saveAlbum, type SmartAlbum } from '../../../shared/api/smartAlbums'
import { ALBUMS_KEY } from '../utils'
import { t } from '../../../shared/i18n'

/** Saved filters: opens them, and saves those that are set. */
export default function SmartAlbums({
  albums,
  active,
  filters,
  onOpen,
}: {
  albums: SmartAlbum[]
  /** The album with exactly the filters that are set. */
  active?: SmartAlbum
  /** What can be saved. Nothing while no filter is set. */
  filters?: ImageHubAssetFilters
  /** Undefined closes the open album. */
  onOpen: (album?: SmartAlbum) => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ALBUMS_KEY })
  const save = useMutation({
    mutationFn: saveAlbum,
    onSuccess: () => {
      setName(null)
      return refresh()
    },
  })
  const remove = useMutation({
    mutationFn: deleteAlbum,
    onSuccess: refresh,
    onSettled: () => setDeleting(null),
  })
  const trimmed = name?.trim() ?? ''
  const failed = save.error ?? remove.error

  if (!albums.length && !filters) return null
  return (
    <div
      // One row on a phone, however many there are. Saving one needs the whole width.
      className={`flex w-full flex-shrink-0 items-center gap-2 ${name === null && !failed ? 'overflow-x-auto [scrollbar-width:none] lg:flex-wrap' : 'flex-wrap'}`}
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
        deleting === active.id ? (
          <>
            <button
              type="button"
              autoFocus
              disabled={remove.isPending}
              onClick={() => remove.mutate(active.id)}
              className="btn btn--danger btn--compact"
            >
              {t('Delete “{name}”', { name: active.name })}
            </button>
            <button
              type="button"
              onClick={() => setDeleting(null)}
              className="btn btn--plain btn--compact"
            >
              {t('Keep')}
            </button>
          </>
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
      ) : filters && name === null ? (
        <button type="button" onClick={() => setName('')} className="btn btn--plain btn--compact">
          {t('Save as album')}
        </button>
      ) : filters ? (
        <form
          className="flex w-full items-center gap-2 lg:w-auto"
          onSubmit={(event) => {
            event.preventDefault()
            if (trimmed) save.mutate({ name: trimmed, filters })
          }}
        >
          <input
            autoFocus
            aria-label={t('Name of the album')}
            placeholder={t('Name of the album')}
            value={name ?? ''}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => setName(event.target.value)}
            className="field min-w-0 flex-1 lg:w-56"
          />
          <button
            type="submit"
            disabled={!trimmed || save.isPending}
            className="btn btn--primary btn--compact"
          >
            {albums.some((album) => album.name === trimmed) ? t('Replace') : t('Save')}
          </button>
          <button
            type="button"
            onClick={() => setName(null)}
            className="btn btn--plain btn--compact"
          >
            {t('Cancel')}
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
