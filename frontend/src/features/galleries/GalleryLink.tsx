import { useRef, useState, type ReactNode } from 'react'
import { galleryLink, type Gallery } from '../../shared/api/galleries'
import { serverOrigin } from '../../shared/native'

const onlyHere = () => /^(localhost|127\.|\[::1\])/.test(new URL(serverOrigin()).hostname)

/** Who can open the links. */
export function LinkReach() {
  return onlyHere() ? (
    <p className="message message--warning">
      Links from here only work on this computer. Open Arciva at an address that others can reach,
      and copy the link there.
    </p>
  ) : (
    <p className="field-hint">
      Everybody with the link can see the photos, unless you set a password. Others can only open it
      if they can reach {new URL(serverOrigin()).host}.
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
      setMessage('Copied.')
    } catch {
      // Browsers only offer the clipboard on secure pages.
      inputRef.current?.focus()
      inputRef.current?.select()
      setMessage('The link is selected. Copy it from here.')
    }
  }
  const share = () =>
    // Closing the share sheet is not a failure.
    void navigator.share({ title: gallery.title, url: link }).catch(() => undefined)

  if (!gallery.token)
    return (
      <div className="space-y-2">
        <p className="message message--warning">
          The secret key of the server has changed. The link still works, but cannot be shown any
          more. For a new one, delete this gallery and share the photos again.
        </p>
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    )
  return (
    <div className="space-y-2">
      <label className="field-label">
        Link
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
          Copy link
        </button>
        {typeof navigator.share === 'function' ? (
          <button type="button" onClick={share} className="btn btn--secondary">
            Share
          </button>
        ) : null}
        <a href={link} target="_blank" rel="noreferrer" className="btn btn--secondary">
          Open
        </a>
        {children}
        <span role="status" className="field-hint">
          {message}
        </span>
      </div>
    </div>
  )
}
