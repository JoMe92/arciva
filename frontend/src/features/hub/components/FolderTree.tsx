import Loading from '../../../components/Loading'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  fetchImageHubFolders,
  type ImageHubAssetFilters,
  type ImageHubFolder,
} from '../../../shared/api/hub'
import { ChevronRightIcon } from '../../workspace/components/icons'
import { t } from '../../../shared/i18n'
import { formatCount } from '../../../shared/format'

const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')
const nameOf = (path: string) => path.split('/').pop() ?? path

type FolderTreeProps = {
  filtersPayload?: ImageHubAssetFilters
  /** Undefined for the photos of all folders. */
  selected?: string
  onSelect: (path?: string) => void
}

/** The folders the photos were imported from. */
export default function FolderTree({ filtersPayload, selected, onSelect }: FolderTreeProps) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['imagehub-folders', filtersPayload],
    queryFn: () => fetchImageHubFolders(filtersPayload),
  })
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const note = 'p-4 text-caption text-text-muted'

  if (isLoading) return <Loading>{t('Loading the folders…')}</Loading>
  if (error)
    return (
      <div role="alert" className={note}>
        <p>{t('The folders could not be loaded. {message}', { message: error.message })}</p>
        <button type="button" onClick={() => void refetch()} className="btn btn--secondary mt-2">
          {t('Try again')}
        </button>
      </div>
    )
  if (!data?.length)
    return (
      <p className={note}>
        {t(
          'No folders yet. Import a folder, and its photos are listed here the way you sorted them.'
        )}
      </p>
    )

  const children = new Map<string, ImageHubFolder[]>()
  for (const folder of data) {
    const parent = parentOf(folder.path)
    children.set(parent, [...(children.get(parent) ?? []), folder])
  }
  // The way to the chosen folder is open, and so is a folder without others beside it.
  const isOpen = (path: string) =>
    toggled[path] ??
    (selected?.startsWith(`${path}/`) || children.get(parentOf(path))?.length === 1)

  const row = (active: boolean) =>
    `flex items-center pr-3 text-body hover:bg-surface-hover ${active ? 'bg-surface-muted font-semibold' : ''}`

  const list = (parent: string, depth: number) => (
    <ul>
      {(children.get(parent) ?? []).map(({ path, asset_count, exported }) => {
        const open = Boolean(isOpen(path))
        const name = nameOf(path)
        return (
          <li key={path}>
            <div className={row(path === selected)} style={{ paddingLeft: depth * 16 }}>
              {children.has(path) ? (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={t('Folders in {name}', { name })}
                  onClick={() => setToggled({ ...toggled, [path]: !open })}
                  className="flex h-control w-9 flex-shrink-0 items-center justify-center lg:h-control-compact"
                >
                  <ChevronRightIcon
                    className={`h-3 w-3 transition-transform ${open ? 'rotate-90' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <span className="w-9 flex-shrink-0" />
              )}
              <button
                type="button"
                aria-current={path === selected ? 'true' : undefined}
                title={path}
                onClick={() => onSelect(path)}
                className="flex h-control min-w-0 flex-1 items-center gap-2 text-left lg:h-control-compact"
              >
                <span className="truncate">{name}</span>
                {exported ? (
                  <span className="badge flex-shrink-0">{t('Export', undefined, 'a file')}</span>
                ) : null}
                <span className="ml-auto flex-shrink-0 text-caption font-normal text-text-muted">
                  {formatCount(asset_count)}
                </span>
              </button>
            </div>
            {open && children.has(path) ? list(path, depth + 1) : null}
          </li>
        )
      })}
    </ul>
  )

  return list('', 0)
}
