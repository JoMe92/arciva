import { useLayoutEffect, useId, useRef, useState } from 'react'
import Field from '../../components/Field'
import LoadFailed from '../../components/LoadFailed'
import Loading from '../../components/Loading'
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
import type { RequestError } from '../../shared/api/request'
import { activeOptions, useGalleryClose } from './galleryDraft'
import { GalleryFields, inDays, USUAL_DAYS } from './GalleryFields'
import GalleryHostSettings from './GalleryHostSettings'
import { GalleryNeed, GalleryNeedButton } from './GalleryNeed'
import { onlyHere, serverHost, serverReach, useInternet } from './reach'
import { SharedGalleryDialog } from './SharedGalleryDialog'
import { LeftOutNote } from '../phone/PhoneNotes'
import { fromServer, t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'

/** As many as the server accepts. */
const MAX_PHOTOS = 500

type Purpose = 'select' | 'deliver' | 'show'
type Destination = 'new' | Gallery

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
    text: t('Allow selection and comments.'),
  },
  {
    value: 'deliver',
    title: t('Deliver finished photos'),
    text: t('Allow full-size downloads only.'),
  },
  {
    value: 'show',
    title: t('Only show photos'),
    text: t('Turn off all extra permissions.'),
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
  // The receipt replaces this dialog. Its own opener belongs to the form that just left.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const queryClient = useQueryClient()
  const initialPurpose = delivers ? 'deliver' : 'show'
  const [options, setOptions] = useState<GalleryOptions>(() => ({
    title,
    expires_at: inDays(USUAL_DAYS),
    ...PRESETS[initialPurpose],
  }))
  const active = activeOptions(options)
  const purpose = PURPOSES.find(({ value }) => {
    const preset = PRESETS[value]
    return (
      preset.downloads === active.downloads &&
      preset.full_size === active.full_size &&
      preset.selection === active.selection &&
      preset.stars === active.stars &&
      preset.comments_allowed === active.comments_allowed
    )
  })?.value
  const { host, connected, isOwner } = useInternet()
  const reach = serverReach()
  const [chosenPlace, setPlace] = useState<'host' | 'here' | null>(null)
  // Whoever has connected a gallery host wants to use it, and a link that only works on
  // this computer helps nobody else.
  const defaultPlace = connected || (isOwner && reach === 'computer') ? 'host' : 'here'
  const place = chosenPlace ?? defaultPlace
  const { close, question } = useGalleryClose(options, place !== defaultPlace, onClose)
  const [page, setPage] = useState<'setup' | 'estimate' | null>(null)
  const settingUp = page === 'setup' && !connected
  const details = page === 'estimate' && connected
  const away = settingUp || details
  const estimateButton = useRef<HTMLButtonElement>(null)
  const previous = useRef<{ top: number; estimate: boolean } | null>(null)
  const show = (next: 'setup' | 'estimate') => {
    // Hiding the long form resets the scrolling body of ModalShell.
    previous.current = {
      top: bodyRef.current?.parentElement?.scrollTop ?? 0,
      estimate: next === 'estimate',
    }
    setPage(next)
  }
  useLayoutEffect(() => {
    if (!previous.current) return
    const scroll = bodyRef.current?.parentElement
    if (scroll) scroll.scrollTop = away ? 0 : previous.current.top
    const button = !away && previous.current.estimate ? estimateButton.current : null
    const target = button ?? bodyRef.current
    target?.focus({ preventScroll: true })
    if (!away) previous.current = null
  }, [away])
  const [choice, setChoice] = useState<Destination>('new')
  const list = useQuery({ queryKey: ['galleries'], queryFn: fetchGalleries, enabled: !delivers })
  const submitting = useRef(false)
  const share = useMutation({
    mutationFn: async (destination: Destination) => {
      if (destination !== 'new') {
        await addToGallery(destination.id, photoIds)
        return { ...destination, status: 'rendering' as const }
      }
      return createGallery({
        ...active,
        on_host: place === 'host',
        title: options.title.trim(),
        project_id: projectId,
        photo_ids: photoIds,
        delivers_id: delivers,
      })
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['galleries'] }),
    onError: (error, destination) => {
      // The gallery may have been deleted between choosing it and sending the photos.
      if (destination !== 'new' && (error as RequestError).status === 404) void list.refetch()
    },
    onSettled: () => {
      submitting.current = false
    },
  })
  const count = countPhotos(photoIds.length)

  if (share.data)
    return (
      <SharedGalleryDialog
        gallery={share.data}
        onClose={() => {
          onClose()
          opener?.focus({ preventScroll: true })
        }}
      />
    )

  const tooMany = photoIds.length > MAX_PHOTOS
  const before = delivers ? [] : (list.data ?? [])
  const existing = choice !== 'new'
  // Keep the choice visible, but only send to a gallery still in the latest list.
  const destination = existing ? before.find(({ id }) => id === choice.id) : 'new'
  const missing = !destination && list.isSuccess && !share.isPending
  const loading =
    !delivers && !share.isPending && (list.isPending || (existing && list.fetchStatus !== 'idle'))
  const listError = !delivers && list.error
  const estimate =
    !existing && !tooMany && connected && place === 'host' && photoIds.length
      ? { photoIds, fullSize: !!active.full_size, downloads: active.downloads }
      : null
  const submitError = away || missing || listError ? undefined : share.error?.message
  const missingHost = !existing && place === 'host' && !connected
  const disabled =
    away ||
    share.isPending ||
    tooMany ||
    !photoIds.length ||
    loading ||
    !!listError ||
    !destination ||
    (!existing && (!options.title.trim() || host.isPending || missingHost))
  const hereTitle = {
    computer: t('Only on this computer'),
    network: t('In your own network'),
    address: t('At the address of this server'),
  }[reach]
  const back = () => setPage(null)
  return createPortal(
    <ModalShell
      title={
        settingUp
          ? t('Set up galleries on the internet')
          : details
            ? t('Storage and traffic')
            : t('Share {count}', { count })
      }
      // What was entered is still there, one step back.
      onClose={away ? back : close}
      closeDisabled={share.isPending}
      formId={formId}
      submitError={submitError}
      primaryLabel={
        submitError
          ? t('Try again')
          : existing
            ? share.isPending
              ? t('Adding…')
              : t('Add to the gallery')
            : share.isPending
              ? t('Creating…')
              : t('Create link')
      }
      primaryDisabled={disabled}
      footerLeft={
        !away && estimate ? (
          <GalleryNeedButton
            {...estimate}
            buttonRef={estimateButton}
            disabled={share.isPending}
            onReview={() => show('estimate')}
          />
        ) : null
      }
      footerRight={
        away ? (
          <button type="button" onClick={back} className="btn btn--secondary">
            {t('Back to the gallery')}
          </button>
        ) : undefined
      }
    >
      <div ref={bodyRef} tabIndex={-1} className="outline-none">
        {settingUp ? <GalleryHostSettings /> : null}
        {details && estimate ? <GalleryNeed {...estimate} /> : null}
        {/* Only hidden, so that every field keeps what was entered. */}
        <form
          id={formId}
          hidden={away}
          aria-busy={share.isPending}
          onSubmit={(event) => {
            event.preventDefault()
            // A second submit can arrive before the pending state is rendered.
            if (disabled || !destination || submitting.current) return
            submitting.current = true
            share.mutate(destination)
          }}
        >
          <fieldset disabled={share.isPending} className="min-w-0 space-y-4">
            <LeftOutNote number={leftOut} />
            {listError ? (
              <LoadFailed onRetry={() => list.refetch()} busy={list.isFetching}>
                {t('Could not load the galleries. {message}', { message: listError.message })}
              </LoadFailed>
            ) : loading && existing ? (
              <Loading>{t('Loading the galleries…')}</Loading>
            ) : null}
            {!delivers ? (
              <Field
                label={t('Gallery')}
                error={
                  missing
                    ? t(
                        'This gallery is no longer available. Choose another gallery or “New gallery”.'
                      )
                    : undefined
                }
                hint={
                  destination && destination !== 'new'
                    ? onlyHere(destination)
                      ? t(
                          'This gallery only opens on this computer. You can put it on the internet next.'
                        )
                      : t('Visitors see the photos with the link they have already.')
                    : undefined
                }
              >
                {(field) => (
                  <div className="relative">
                    {loading && !existing ? (
                      <div className="pointer-events-none absolute inset-0 flex items-center px-4">
                        <Loading inlineOfflineHint={t('Gallery')}>
                          {t('Loading the galleries…')}
                        </Loading>
                      </div>
                    ) : null}
                    <select
                      aria-hidden={loading && !existing}
                      disabled={!before.length && !existing}
                      value={existing ? choice.id : ''}
                      onChange={({ target: { value } }) => {
                        const next = value ? before.find(({ id }) => id === value) : 'new'
                        if (!next || submitting.current) return
                        share.reset()
                        setChoice(next)
                      }}
                      {...field}
                    >
                      <option value="">{loading && !existing ? '' : t('New gallery')}</option>
                      {existing && !destination ? (
                        <option value={choice.id} disabled>
                          {choice.title}
                        </option>
                      ) : null}
                      {before.map(({ id, title: name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </Field>
            ) : null}
            <fieldset hidden={existing} disabled={existing} className="min-w-0 space-y-4">
              <OptionCards
                legend={t('What is the gallery for?')}
                name="gallery-purpose"
                options={PURPOSES}
                value={purpose ?? null}
                onChange={(next) => setOptions((now) => ({ ...now, ...PRESETS[next] }))}
              />
              <div role="status" className="grid field-hint">
                <span
                  className={`col-start-1 row-start-1 ${purpose ? '' : 'invisible'}`}
                  aria-hidden={!purpose}
                >
                  {t('Adjust the preset under Visitor permissions.')}
                </span>
                {purpose ? null : (
                  <span className="col-start-1 row-start-1">{t('Custom permissions')}</span>
                )}
              </div>
              {delivers ? (
                <p className="field-hint">
                  {t(
                    'The photos have their edits of now, from the project they were added to last.'
                  )}
                </p>
              ) : null}
              <GalleryFields
                audience={
                  <>
                    <OptionCards
                      legend={t('Who should be able to open it?')}
                      name="gallery-place"
                      value={place}
                      onChange={setPlace}
                      options={[
                        {
                          value: 'host',
                          title: t('Everybody with the link, on the internet'),
                          disabled: host.isPending || (!connected && !isOwner),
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
                                  show('setup')
                                }}
                                className="btn btn--secondary"
                                disabled={host.isPending}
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
                    {missingHost ? (
                      <p
                        className={host.isPending ? 'message invisible' : 'message'}
                        aria-hidden={host.isPending}
                      >
                        {t(
                          'To create the link, set up the internet above, or choose “{place}”. You can put the gallery on the internet later.',
                          { place: hereTitle }
                        )}
                      </p>
                    ) : null}
                  </>
                }
                options={options}
                onHost={place === 'host'}
                onChange={setOptions}
              />
            </fieldset>
            {tooMany ? (
              <p role="alert" className="message message--danger">
                {t('A gallery can have up to {MAX_PHOTOS} photos. Select fewer.', { MAX_PHOTOS })}
              </p>
            ) : null}
          </fieldset>
        </form>
      </div>
      {question}
    </ModalShell>,
    document.body
  )
}
