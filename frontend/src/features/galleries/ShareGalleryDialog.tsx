import { useEffect, useId, useRef, useState } from 'react'
import Field from '../../components/Field'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import OptionCards from '../../components/OptionCards'
import {
  addToGallery,
  createGallery,
  fetchGalleries,
  type Gallery,
  type GalleryOptions,
} from '../../shared/api/galleries'
import { GalleryFields, inDays, USUAL_DAYS } from './GalleryFields'
import GalleryHostSettings from './GalleryHostSettings'
import { onlyHere, serverHost, serverReach, useInternet } from './reach'
import { SharedGalleryDialog } from './SharedGalleryDialog'
import { LeftOutNote } from '../phone/PhoneNotes'
import { fromServer, t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'

/** As many as the server accepts. */
const MAX_PHOTOS = 500

type Purpose = 'select' | 'deliver' | 'show'

const NOTHING = {
  downloads: false,
  full_size: false,
  selection: false,
  selection_limit: null,
  stars: false,
  comments_allowed: false,
}
/** What each purpose turns on. All of it can be changed below. */
const PRESETS: Record<Purpose, typeof NOTHING> = {
  select: { ...NOTHING, selection: true, comments_allowed: true },
  deliver: { ...NOTHING, downloads: true, full_size: true },
  show: NOTHING,
}
const PURPOSES: { value: Purpose; title: string; text: string }[] = [
  {
    value: 'select',
    title: t('A client selects photos'),
    text: t('Visitors mark their favourites, write comments, and send you the selection.'),
  },
  {
    value: 'deliver',
    title: t('Deliver finished photos'),
    text: t('Visitors download the photos in full size.'),
  },
  {
    value: 'show',
    title: t('Only show photos'),
    text: t('Visitors look at the photos, without a download button.'),
  },
]

/** Makes a gallery of photos, and gives the link to it. */
export function ShareGalleryDialog({
  photoIds,
  leftOut = 0,
  projectId,
  title,
  delivers,
  onClose,
}: {
  photoIds: string[]
  /** Photos that the server does not have yet. */
  leftOut?: number
  projectId: string | null
  title: string
  /** The gallery whose selection these photos are, finished. */
  delivers?: string
  onClose: () => void
}) {
  const formId = useId()
  const bodyRef = useRef<HTMLDivElement>(null)
  const queryClient = useQueryClient()
  const [purpose, setPurpose] = useState<Purpose>(delivers ? 'deliver' : 'show')
  const [options, setOptions] = useState<GalleryOptions>(() => ({
    title,
    expires_at: inDays(USUAL_DAYS),
    ...PRESETS[purpose],
  }))
  const { host, connected, isOwner } = useInternet()
  const reach = serverReach()
  const [chosenPlace, setPlace] = useState<'host' | 'here' | null>(null)
  // Whoever has connected a gallery host wants to use it, and a link that only works on
  // this computer helps nobody else.
  const place = chosenPlace ?? (connected || (isOwner && reach === 'computer') ? 'host' : 'here')
  const [asked, setAsked] = useState(false)
  const settingUp = asked && !connected
  const wasSettingUp = useRef(false)
  useEffect(() => {
    // The button that had the focus is gone.
    if (settingUp !== wasSettingUp.current) bodyRef.current?.focus()
    wasSettingUp.current = settingUp
  }, [settingUp])
  /** The gallery that gets the photos, or empty for a new one. */
  const [existing, setExisting] = useState('')
  const create = useMutation({
    mutationFn: async (before: Gallery | undefined) => {
      if (before) {
        await addToGallery(before.id, photoIds)
        return { ...before, status: 'rendering' as const }
      }
      return createGallery({
        ...options,
        on_host: place === 'host',
        title: options.title.trim(),
        project_id: projectId,
        photo_ids: photoIds,
        delivers_id: delivers,
      })
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['galleries'] }),
  })
  const list = useQuery({ queryKey: ['galleries'], queryFn: fetchGalleries })
  const count = countPhotos(photoIds.length)

  if (create.data) return <SharedGalleryDialog gallery={create.data} onClose={onClose} />

  const tooMany = photoIds.length > MAX_PHOTOS
  const before = delivers ? [] : (list.data ?? [])
  const missingHost = !existing && place === 'host' && !connected
  const hereTitle = {
    computer: t('Only on this computer'),
    network: t('In your own network'),
    address: t('At the address of this server'),
  }[reach]
  const back = () => setAsked(false)
  return createPortal(
    <ModalShell
      title={settingUp ? t('Set up galleries on the internet') : t('Share {count}', { count })}
      // What was entered is still there, one step back.
      onClose={settingUp ? back : onClose}
      formId={formId}
      primaryLabel={
        existing
          ? create.isPending
            ? t('Adding…')
            : t('Add to the gallery')
          : create.isPending
            ? t('Creating…')
            : t('Create link')
      }
      primaryDisabled={
        create.isPending ||
        tooMany ||
        !photoIds.length ||
        (!existing && !options.title.trim()) ||
        // Until then, it is not known where the gallery can be.
        host.isPending ||
        missingHost
      }
      footerRight={
        settingUp ? (
          <button type="button" onClick={back} className="btn btn--secondary">
            {t('Back to the gallery')}
          </button>
        ) : undefined
      }
    >
      <div ref={bodyRef} tabIndex={-1} className="outline-none">
        {settingUp ? <GalleryHostSettings /> : null}
        {/* Only hidden, so that every field keeps what was entered. */}
        <form
          id={formId}
          hidden={settingUp}
          onSubmit={(event) => {
            event.preventDefault()
            create.mutate(before.find(({ id }) => id === existing))
          }}
          className="space-y-4"
        >
          <LeftOutNote number={leftOut} />
          {before.length ? (
            <Field label={t('Gallery')}>
              {(field) => (
                <select
                  value={existing}
                  onChange={({ target }) => setExisting(target.value)}
                  {...field}
                >
                  <option value="">{t('New gallery')}</option>
                  {before.map(({ id, title: name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ) : null}
          {existing ? (
            <p className="field-hint">
              {before.some((gallery) => gallery.id === existing && onlyHere(gallery))
                ? t(
                    'This gallery only opens on this computer. You can put it on the internet next.'
                  )
                : t('Visitors see the photos with the link they have already.')}
            </p>
          ) : (
            <>
              <OptionCards
                legend={t('What is the gallery for?')}
                name="gallery-purpose"
                options={PURPOSES}
                value={purpose}
                onChange={(next) => {
                  setPurpose(next)
                  setOptions((now) => ({ ...now, ...PRESETS[next] }))
                }}
              />
              {delivers ? (
                <p className="field-hint">
                  {t(
                    'The photos have their edits of now, from the project they were added to last.'
                  )}
                </p>
              ) : null}
              <OptionCards
                legend={t('Who should be able to open it?')}
                name="gallery-place"
                value={place}
                onChange={setPlace}
                options={[
                  {
                    value: 'host',
                    title: t('Everybody with the link, on the internet'),
                    disabled: !connected && !isOwner,
                    text: connected
                      ? host.data?.problem
                        ? `${fromServer(host.data.problem)} ${t('Arciva tries again by itself.')}`
                        : t('Also while your Arciva is off. Your library stays at home.')
                      : host.data?.setting_up
                        ? t('It is being set up. This can take a few minutes.')
                        : isOwner
                          ? t(
                              'Not set up yet. You do it once, and it costs about 15 cents a month without visitors.'
                            )
                          : t('Not set up. Only the owner of this server can do that.'),
                    side:
                      !connected && isOwner ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPlace('host')
                            setAsked(true)
                          }}
                          className="btn btn--secondary"
                        >
                          {host.data?.setting_up ? t('Show the setup') : t('Set up now')}
                        </button>
                      ) : undefined,
                  },
                  {
                    value: 'here',
                    title: hereTitle,
                    text:
                      reach === 'computer'
                        ? t('To try it out. Clients cannot open the link.')
                        : reach === 'network'
                          ? t(
                              'For people who can reach {host}, such as at home or with Tailscale. Clients elsewhere cannot open the link.',
                              { host: serverHost() }
                            )
                          : t('For everybody who can reach {host}.', { host: serverHost() }),
                  },
                ]}
              />
              {missingHost && !host.isPending ? (
                <p className="message">
                  {t(
                    'To create the link, set up the internet above, or choose “{place}”. You can put the gallery on the internet later.',
                    { place: hereTitle }
                  )}
                </p>
              ) : null}
              <GalleryFields
                options={options}
                onHost={place === 'host'}
                photoIds={tooMany || !connected ? undefined : photoIds}
                onChange={setOptions}
              />
              <p className="field-hint">
                {options.downloads && options.full_size
                  ? t(
                      'Visitors need no account. They get copies with your edits, without place and camera data. Your originals and all other photos stay private.'
                    )
                  : t(
                      'Visitors need no account. They get copies with your edits, 2048 pixels wide or high, without place and camera data. Your originals and all other photos stay private.'
                    )}
              </p>
            </>
          )}
          {tooMany ? (
            <p role="alert" className="message message--danger">
              {t('A gallery can have up to {MAX_PHOTOS} photos. Select fewer.', { MAX_PHOTOS })}
            </p>
          ) : null}
          {create.error ? (
            <p role="alert" className="message message--danger">
              {create.error.message}
            </p>
          ) : null}
        </form>
      </div>
    </ModalShell>,
    document.body
  )
}
