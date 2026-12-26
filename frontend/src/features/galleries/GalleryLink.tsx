import { useRef, useState, type ReactNode } from 'react'
import { galleryLink, type Gallery } from '../../shared/api/galleries'
import { serverOrigin } from '../../shared/native'
import { t } from '../../shared/i18n'

const onlyHere = () => /^(localhost|127\.|\[::1\])/.test(new URL(serverOrigin()).hostname)

/** Who can open the links. */
export function LinkReach({ onHost = false }: { onHost?: boolean }) {
  if (onHost)
    return (
      <p className="field-hint">
        {t('Everybody with the link can see the photos, unless you set a password.')}
      </p>
    )
  return onlyHere() ? (
    <p className="message message--warning">
      {t(
        'Links from here only work on this computer. Open Arciva at an address that others can reach, and copy the link there.'
      )}
    </p>
  ) : (
    <p className="field-hint">
      {t(
        'Everybody with the link can see the photos, unless you set a password. Others can only open it if they can reach {host}.',
        { host: new URL(serverOrigin()).host }
      )}
    </p>
  )
}

/** The link of a gallery, to copy or to pass on. */
export function GalleryLink({
  gallery,
  main = false,
  children,
}: {
  gallery: Gallery
  /** Copying is what the view is for. */
  main?: boolean
  /** More buttons. */
  children?: ReactNode
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const link = galleryLink(gallery)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setMessage(t('Copied.'))
    } catch {
      // Browsers only offer the clipboard on secure pages.
      inputRef.current?.focus()
      inputRef.current?.select()
      setMessage(t('The link is selected. Copy it from here.'))
    }
  }
  const share = () =>
    // Closing the share sheet is not a failure.
    void navigator.share({ title: gallery.title, url: link }).catch(() => undefined)

  if (!gallery.token)
    return (
      <div className="space-y-2">
        <p className="message message--warning">
          {t(
            'The secret key of the server has changed. The link still works, but cannot be shown any more. For a new one, delete this gallery and share the photos again.'
          )}
        </p>
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    )
  return (
    <div className="space-y-2">
      <label className="field-label">
        {t('Link')}
        <input
          ref={inputRef}
          type="text"
          readOnly
          value={link}
          onFocus={(event) => event.target.select()}
          className="field"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void copy()}
          className={`btn ${main ? 'btn--primary' : 'btn--secondary'}`}
        >
          {t('Copy link')}
        </button>
        {typeof navigator.share === 'function' ? (
          <button type="button" onClick={share} className="btn btn--secondary">
            {t('Share')}
          </button>
        ) : null}
        <a href={link} target="_blank" rel="noreferrer" className="btn btn--secondary">
          {t('Open')}
        </a>
        {children}
        <span role="status" className="field-hint">
          {message}
        </span>
      </div>
    </div>
  )
}
