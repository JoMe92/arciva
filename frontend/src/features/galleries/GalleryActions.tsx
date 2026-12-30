import type { ReactNode } from 'react'
import type { MenuItem } from '../../components/MenuEntries'
import type { Gallery } from '../../shared/api/galleries'
import { rich, t } from '../../shared/i18n'
import TrashIcon from '../../shared/icons/TrashIcon'
import { GalleryLink, GalleryMenu } from './GalleryLink'
import { hasEnded } from './GalleryState'

/** The link of a gallery and its menu, the same in the list and on its page. */
export function GalleryActions({
  gallery,
  filled,
  managed,
  onPublish,
  onChange,
  onDelete,
  children,
}: {
  gallery: Gallery
  /** For its page: whether the main button is filled, and that nothing leads there. */
  filled?: boolean
  managed?: boolean
  onPublish: () => void
  onChange: () => void
  onDelete: () => void
  /** More buttons. */
  children?: ReactNode
}) {
  const change: MenuItem = {
    key: 'change',
    separated: true,
    label: t('Change gallery…'),
    onSelect: onChange,
  }
  const remove: MenuItem = {
    key: 'delete',
    danger: true,
    separated: true,
    label: t('Delete gallery…'),
    icon: <TrashIcon className="h-5 w-5" />,
    onSelect: onDelete,
  }
  if (hasEnded(gallery))
    return (
      <>
        <p className="message message--warning">
          {rich('The link does not work any more. Choose <0>Change</0> to open it again.', [
            <strong />,
          ])}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onChange}
            aria-label={t('Change {title}', { title: gallery.title })}
            className="btn btn--secondary"
          >
            {t('Change')}
          </button>
          {children}
          <GalleryMenu gallery={gallery} items={[remove]} />
        </div>
      </>
    )
  // Without a connection to the gallery host, there is no link.
  if (gallery.on_host && !gallery.link)
    return (
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <GalleryMenu gallery={gallery} items={[{ ...change, separated: false }, remove]} />
      </div>
    )
  return (
    <GalleryLink
      gallery={gallery}
      filled={filled}
      managed={managed}
      menu={[change, remove]}
      onPublish={onPublish}
    >
      {children}
    </GalleryLink>
  )
}
