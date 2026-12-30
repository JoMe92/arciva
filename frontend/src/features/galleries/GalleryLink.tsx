import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Field from '../../components/Field'
import type { MenuItem } from '../../components/MenuEntries'
import { OverflowMenu } from '../../components/OverflowMenu'
import { galleryLink, type Gallery } from '../../shared/api/galleries'
import { rich, t } from '../../shared/i18n'
import { isTouchDevice } from '../../shared/photoFiles'
import { shareWithDevice } from '../../shared/share'
import { galleryMessage } from './message'
import { onlyHere, serverHost, serverReach, useInternet } from './reach'

/** Who can open the link of this gallery. */
export function LinkReach({ gallery }: { gallery: Pick<Gallery, 'on_host'> }) {
  const { possible } = useInternet()
  if (gallery.on_host)
    return (
      <p className="field-hint">
        {t('Everybody with the link can see the photos, unless you set a password.')}
      </p>
    )
  const reach = serverReach()
  if (reach === 'computer')
    return (
      <div className="message message--warning space-y-1">
        <p>
          {rich(
            '<0>This gallery is not on the internet yet.</0> Only you can see it, on this computer. So that clients can open it, Arciva uploads copies of these photos to a small server of its own on the internet. Your library stays at home.',
            [<strong />]
          )}
        </p>
        {possible ? null : <p>{t('Only the owner of this server can set that up.')}</p>}
      </div>
    )
  return (
    <p className="field-hint">
      {reach === 'network'
        ? t(
            'This gallery is not on the internet. Only people in your own network can open the link, where {host} can be reached.',
            { host: serverHost() }
          )
        : t(
            'Everybody with the link can see the photos, unless you set a password. Others can only open it if they can reach {host}.',
            { host: serverHost() }
          )}
    </p>
  )
}

/** What is not needed every day. */
export const GalleryMenu = ({ gallery, items }: { gallery: Gallery; items: MenuItem[] }) => (
  <OverflowMenu trigger="plain" label={t('Actions for {title}', { title: gallery.title })} items={items} />
)

/**
 * What can be done with the link of a gallery, the same in the dialog, in the list and on
 * its page. The main button follows from where the gallery is: a link that nobody else can
 * open is not offered to be copied.
 */
export function GalleryLink({
  gallery,
  filled = false,
  menu,
  managed = false,
  onPublish,
  onManage,
  children,
}: {
  gallery: Gallery
  /** Whether the main button is the one filled button of its view. */
  filled?: boolean
  /** Everything but the main button goes into this menu, before its other entries. */
  menu?: MenuItem[]
  /** On the page of the gallery itself, nothing leads there. */
  managed?: boolean
  /** Opens the dialog that puts the gallery on the internet. */
  onPublish: () => void
  /** Before the page of the gallery opens. */
  onManage?: () => void
  /** More buttons. */
  children?: ReactNode
}) {
  const navigate = useNavigate()
  const { possible } = useInternet()
  const inputRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const [message, setMessage] = useState('')
  const [failedLink, setFailedLink] = useState<string | null>(null)
  /** The text for others, if the browser does not offer the clipboard. */
  const [text, setText] = useState<string | null>(null)
  useEffect(() => textRef.current?.select(), [text])

  const publish: MenuItem[] =
    !gallery.on_host && possible
      ? [{ key: 'publish', label: t('Put on the internet…'), onSelect: onPublish }]
      : []
  if (!gallery.token)
    return (
      <div className="space-y-2">
        <p className="message message--warning">
          {t(
            'The secret key of the server has changed. The link still works, but cannot be shown any more. For a new one, delete this gallery and share the photos again.'
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {children}
          {menu ? <GalleryMenu gallery={gallery} items={[...publish, ...menu]} /> : null}
        </div>
      </div>
    )

  const link = galleryLink(gallery)
  const closed = onlyHere(gallery)
  const shareFailed = !closed && failedLink === link
  const copy = async () => {
    setFailedLink(null)
    setText(null)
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
  const copyMessage = async () => {
    const all = galleryMessage(gallery)
    try {
      await navigator.clipboard.writeText(all)
      setText(null)
      setMessage(t('Message copied.'))
    } catch {
      setText(all)
      setMessage(t('The message is selected. Copy it from here.'))
    }
  }
  const share = async () => {
    setMessage('')
    const result = await shareWithDevice({ title: gallery.title, url: link })
    setFailedLink(result === 'failed' ? link : null)
  }

  const send: MenuItem =
    shareFailed || (isTouchDevice() && typeof navigator.share === 'function')
      ? {
          key: 'send',
          label: shareFailed ? t('Try again') : t('Send to…'),
          onSelect: () => void share(),
        }
      : { key: 'message', label: t('Copy message'), onSelect: () => void copyMessage() }
  // Until it has arrived there, visitors see nothing.
  const visible = !gallery.on_host || gallery.published
  const main = `btn ${filled ? 'btn--primary' : 'btn--secondary'}`
  const visit = (look: string) => (
    <a href={link} target="_blank" rel="noreferrer" className={look}>
      {t('View as a visitor')}
    </a>
  )
  return (
    <div className="space-y-2">
      {closed ? null : (
        <Field label={t('Link')}>
          {(field) => (
            <input
              {...field}
              ref={inputRef}
              type="text"
              readOnly
              value={link}
              onFocus={(event) => event.target.select()}
            />
          )}
        </Field>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!closed ? (
          <button type="button" onClick={() => void copy()} className={main}>
            {t('Copy link')}
          </button>
        ) : possible ? (
          <button type="button" onClick={onPublish} className={main}>
            {t('Put on the internet…')}
          </button>
        ) : (
          visit(main)
        )}
        {children}
        {!closed && (!menu || shareFailed) ? (
          <button type="button" onClick={send.onSelect} className="btn btn--secondary">
            {send.label}
          </button>
        ) : null}
        {menu ? (
          <GalleryMenu
            gallery={gallery}
            items={[
              ...(visible && (!closed || possible)
                ? [
                    {
                      key: 'open',
                      label: t('View as a visitor'),
                      onSelect: () => window.open(link, '_blank', 'noopener'),
                    },
                  ]
                : []),
              ...(managed
                ? []
                : [
                    {
                      key: 'manage',
                      label: t('Manage'),
                      onSelect: () => navigate(`/galleries/${gallery.id}`),
                    },
                  ]),
              ...(closed || shareFailed ? [] : [send]),
              ...(closed ? [] : publish),
              ...menu,
            ]}
          />
        ) : (
          <>
            {visible && (!closed || possible) ? visit('btn btn--secondary') : null}
            <Link to={`/galleries/${gallery.id}`} onClick={onManage} className="btn btn--secondary">
              {t('Manage')}
            </Link>
            {closed || !publish.length ? null : (
              <button type="button" onClick={onPublish} className="btn btn--secondary">
                {t('Put on the internet…')}
              </button>
            )}
          </>
        )}
        <span role="status" className="field-hint">
          {message}
        </span>
      </div>
      {shareFailed ? (
        <p role="alert" className="message message--danger">
          {t('This device could not share the link. Try again or copy the link.')}
        </p>
      ) : null}
      {text !== null ? (
        <Field label={t('Message')}>
          {(field) => <textarea {...field} ref={textRef} readOnly rows={5} value={text} />}
        </Field>
      ) : null}
    </div>
  )
}
