import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import type { CreationAsset, CreationPage, CreationSize } from '../../shared/api/creations'
import { ChevronLeftIcon, ChevronRightIcon } from '../workspace/components/icons'
import PageView from './PageView'
import { t } from '../../shared/i18n'
import { countPages } from '../../shared/countPhotos'

/** All pages of a draft. Those of a book lie side by side as in the open book. */
export default function PageOverview({
  pages,
  size,
  photos,
  missing,
  current,
  book,
  onOpen,
  onMove,
  onClose,
}: {
  pages: CreationPage[]
  size: CreationSize
  photos: CreationAsset[]
  missing: string[]
  current: number
  book: boolean
  onOpen: (page: number) => void
  onMove: (from: number, to: number) => void
  onClose: () => void
}) {
  const pictures = Object.fromEntries(
    photos.map(({ id, medium_url, thumb_url }) => [id, medium_url ?? thumb_url])
  )
  const name = (index: number) =>
    book && index === 0
      ? t('Cover', undefined, 'of a book')
      : t('Page {value}', { value: index + 1 })
  return createPortal(
    <ModalShell
      title={t('All pages')}
      subtitle={countPages(pages.length)}
      wide
      onClose={onClose}
      done
    >
      <ol
        aria-label={t('Pages')}
        className={`draft-overview grid gap-y-3 ${
          book ? 'grid-cols-2 gap-x-0 sm:grid-cols-4' : 'grid-cols-2 gap-x-3 sm:grid-cols-4'
        }`}
      >
        {pages.map((page, index) => (
          <li
            key={index}
            className={`min-w-0 ${book && index === 0 ? 'col-start-2' : ''} ${
              // A gap after each open pair, where two of them are in a row.
              book && index % 2 === 0 ? 'pr-2' : book ? 'pl-2' : ''
            }`}
          >
            <button
              type="button"
              aria-current={index === current ? 'page' : undefined}
              aria-label={t('Open {index}', { index: name(index) })}
              onClick={() => onOpen(index)}
              className="block w-full border border-border shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-[current]:outline-2 aria-[current]:outline-primary"
            >
              <PageView size={size} page={page} pictures={pictures} missing={missing} />
            </button>
            <div className="draft-actions flex items-center justify-between">
              <button
                type="button"
                aria-label={t('Move {index} forward', { index: name(index) })}
                disabled={index === 0}
                onClick={() => onMove(index, index - 1)}
                title={t('Move {index} forward', { index: name(index) })}
                className="icon-button"
              >
                <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
              </button>
              <span className="text-center text-caption text-text-muted">{name(index)}</span>
              <button
                type="button"
                aria-label={t('Move {index} back', { index: name(index) })}
                disabled={index === pages.length - 1}
                onClick={() => onMove(index, index + 1)}
                title={t('Move {index} back', { index: name(index) })}
                className="icon-button"
              >
                <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ol>
    </ModalShell>,
    document.body
  )
}
