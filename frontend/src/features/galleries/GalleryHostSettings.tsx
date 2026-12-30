import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import Field from '../../components/Field'
import HelpLink from '../../components/HelpLink'
import Section from '../../components/Section'
import OptionCards from '../../components/OptionCards'
import {
  connectGalleryHost,
  disconnectGalleryHost,
  fetchGalleryHost,
  fetchGalleryHostImage,
  GALLERY_HOST_KEY,
  setUpAtFly,
  type GalleryHost,
} from '../../shared/api/galleryHost'
import { fromServer, rich, t } from '../../shared/i18n'
import LoadFailed from '../../components/LoadFailed'
import AskAssistant from '../agent/AskAssistant'
import { appToken, flyName, ORGANISATION_TOKEN } from './fly'
import { FlyToken } from './FlyToken'
import { GalleryHostSpace } from './GalleryHostSpace'

const STEPS = {
  app: t('Reserving the address…'),
  volume: t('Creating the storage…'),
  machine: t('Starting the server…'),
  start: t('Waiting until it answers. This can take a few minutes…'),
}
const GALLERY_IMAGE_KEY = [...GALLERY_HOST_KEY, 'image']

type Way = 'new' | 'existing' | 'own'

/** Others with the same idea took the plain name already. */
const proposedName = () => {
  const random = crypto.getRandomValues(new Uint8Array(3))
  return `arciva-${Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

/** Connects Arciva to the small server that shows galleries on the internet. */
export default function GalleryHostSettings() {
  const queryClient = useQueryClient()
  const { data, error, refetch } = useQuery({
    queryKey: GALLERY_HOST_KEY,
    queryFn: fetchGalleryHost,
    refetchInterval: ({ state }) => (state.data?.setting_up ? 2_000 : 30_000),
  })
  // Reconnecting or switching the setup path would hide an operation the host already received.
  const changing = useIsMutating({ mutationKey: GALLERY_HOST_KEY }) > 0
  const [chosen, setWay] = useState<Way | null>(null)
  const [renewing, setRenewing] = useState(false)
  const [leaving, setLeaving] = useState(false)
  // Whoever is connected already has one.
  const way: Way = chosen ?? (!data?.address ? 'new' : flyName(data.address) ? 'existing' : 'own')
  const keep = (state: GalleryHost) => queryClient.setQueryData(GALLERY_HOST_KEY, state)

  return (
    <Section
      title={t('Galleries on the internet')}
      hint={t(
        'For clients who only have a browser. Arciva sends copies of the shared photos to a small server on the internet. Your own server stays closed, and nobody reaches it from there.'
      )}
    >
      {error ? (
        <LoadFailed onRetry={refetch}>{error.message}</LoadFailed>
      ) : !data ? null : data.setting_up ? (
        <p role="status" className="message">
          {data.step ? STEPS[data.step] : t('Setting up…')}
        </p>
      ) : data.connected && !renewing ? (
        <>
          <div>
            <p className="text-body">{t('Connected to')}</p>
            <p className="select-all break-all font-mono text-body">{data.address}</p>
          </div>
          {data.setup_error ? (
            <p role="alert" className="message message--danger">
              {fromServer(data.setup_error)}
            </p>
          ) : null}
          {data.problem ? (
            <p role="status" className="message message--warning">
              {fromServer(data.problem)} {t('Arciva tries again by itself.')}
            </p>
          ) : (
            <p className="message message--success">
              {t('Choose “Everybody with the link, on the internet” when you share photos.')}
            </p>
          )}
          <AskAssistant about={data.setup_error ?? data.problem} />
          <fieldset disabled={changing} className="flex min-w-0 flex-wrap gap-2">
            <button type="button" onClick={() => setRenewing(true)} className="btn btn--secondary">
              {t('Update or connect again')}
            </button>
            <button
              type="button"
              onClick={() => setLeaving(true)}
              className="btn btn--danger-plain"
            >
              {t('Disconnect')}
            </button>
          </fieldset>
          <GalleryHostSpace address={data.address} />
        </>
      ) : (
        <fieldset disabled={changing} className="min-w-0 space-y-3">
          <OptionCards<Way>
            legend={t('Gallery host')}
            name="gallery-host-way"
            value={way}
            onChange={setWay}
            options={[
              {
                value: 'new',
                title: t('Set up a new gallery host'),
                text: t('Arciva does it for you, in your account at Fly.io.'),
              },
              {
                value: 'existing',
                title: t('I have a gallery host already'),
                text: t('At Fly.io. Arciva connects to it and updates it.'),
              },
              {
                value: 'own',
                title: t('Another server'),
                text: t('For a gallery host that you run yourself.'),
              },
            ]}
          />
          {way !== 'own' ? (
            <FlyForm
              key={way}
              existing={way === 'existing'}
              known={data.address}
              problem={data.setup_error}
              onCancel={renewing ? () => setRenewing(false) : undefined}
              onStarted={(state) => {
                keep(state)
                setRenewing(false)
              }}
            />
          ) : (
            <OwnForm
              known={data.address}
              onCancel={renewing ? () => setRenewing(false) : undefined}
              onConnected={(state) => {
                keep(state)
                setRenewing(false)
              }}
            />
          )}
        </fieldset>
      )}
      {leaving ? <Disconnect onClose={() => setLeaving(false)} /> : null}
    </Section>
  )
}

/** Sets up a new gallery host, or connects one that is there. */
function FlyForm({
  existing,
  known,
  problem,
  onCancel,
  onStarted,
}: {
  existing: boolean
  known: string | null
  problem: string | null
  onCancel?: () => void
  onStarted: (state: GalleryHost) => void
}) {
  const [token, setToken] = useState('')
  const [name, setName] = useState(() => flyName(known) ?? (existing ? '' : proposedName()))
  const image = useQuery({
    queryKey: GALLERY_IMAGE_KEY,
    queryFn: fetchGalleryHostImage,
    staleTime: 60_000,
  })
  const start = useMutation({
    mutationKey: GALLERY_HOST_KEY,
    mutationFn: () => setUpAtFly({ token: token.trim(), name, organisation: 'personal', existing }),
    onSuccess: (state) => {
      setToken('')
      onStarted(state)
    },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    start.mutate()
  }
  const failure = start.error?.message ?? (problem ? fromServer(problem) : null)
  const missing = image.data?.state === 'missing'
  // Asked first, so that nobody creates a token in vain.
  if (!existing && image.isPending)
    return (
      <p role="status" className="message">
        {t('Checking whether Fly.io can load the gallery host…')}
      </p>
    )
  if (!existing && missing)
    return (
      <>
        <p className="message message--warning">
          {rich(
            'Nothing can be set up at Fly.io right now, and you need no token yet: the gallery host of this version of Arciva is not public, so Fly.io cannot load it. Try again after the next update of Arciva, or <0>publish your own build</0>.',
            [<HelpLink to="galleryHostBuild" />]
          )}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          {onCancel ? (
            <button type="button" onClick={onCancel} className="btn btn--plain">
              {t('Cancel')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void image.refetch()}
            disabled={image.isFetching}
            className="btn btn--secondary"
          >
            {image.isFetching ? t('Checking…') : t('Check again')}
          </button>
        </div>
      </>
    )
  return (
    <form onSubmit={submit} className="space-y-3">
      <Field
        label={existing ? t('Name of your gallery host') : t('Name of the address')}
        hint={
          existing
            ? t('The part before “.fly.dev” in its address.')
            : t('Clients see it in the link: https://{name}.fly.dev', { name: name || '…' })
        }
      >
        {(field) => (
          <input
            type="text"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            minLength={3}
            maxLength={30}
            pattern="[a-z][a-z0-9\-]+[a-z0-9]"
            value={name}
            onChange={(event) => setName(event.target.value.toLowerCase())}
            {...field}
          />
        )}
      </Field>
      <FlyToken
        first={
          existing
            ? undefined
            : rich(
                'Log in at <0>fly.io</0>. You need an account with a way to pay or credit. Without visitors, it costs about 15 cents a month.',
                [
                  <a
                    href="https://fly.io/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  />,
                ]
              )
        }
        command={existing ? appToken(name || 'NAME') : ORGANISATION_TOKEN}
        where={
          existing
            ? t('open the application at fly.io, and create it under “Tokens”.')
            : t('choose your organisation at fly.io, and create it under “Tokens”.')
        }
        value={token}
        onChange={setToken}
      />
      {existing ? (
        <p className="field-hint">
          {missing
            ? t(
                'Its galleries stay. Fly.io cannot load a newer version at the moment, so it keeps the one it has.'
              )
            : t('Its galleries stay, and it gets the version that fits this Arciva.')}{' '}
          {t('Another Arciva that uses it has to be connected again afterwards.')}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="message message--danger">
          {failure}
        </p>
      ) : null}
      <AskAssistant about={failure} />
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel ? (
          <button type="button" onClick={onCancel} className="btn btn--plain">
            {t('Cancel')}
          </button>
        ) : null}
        <button type="submit" disabled={start.isPending} className="btn btn--secondary">
          {t('Connect with Fly.io')}
        </button>
      </div>
    </form>
  )
}

function OwnForm({
  known,
  onCancel,
  onConnected,
}: {
  known: string | null
  onCancel?: () => void
  onConnected: (state: GalleryHost) => void
}) {
  const [address, setAddress] = useState(known ?? '')
  const [key, setKey] = useState('')
  const connect = useMutation({
    mutationKey: GALLERY_HOST_KEY,
    mutationFn: () => connectGalleryHost({ address, key }),
    onSuccess: onConnected,
  })
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        connect.mutate()
      }}
      className="space-y-3"
    >
      <p className="field-hint">
        {rich('For a gallery host that you run yourself, see <0>the documentation</0>.', [
          <HelpLink to="galleryHost" />,
        ])}
      </p>
      <Field label={t('Address of the gallery host')}>
        {(field) => (
          <input
            type="text"
            required
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={'https://'}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            {...field}
          />
        )}
      </Field>
      <Field label={t('Key of the gallery host')}>
        {(field) => (
          <input
            type="password"
            required
            minLength={20}
            autoComplete="off"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            {...field}
          />
        )}
      </Field>
      {connect.error ? (
        <p role="alert" className="message message--danger">
          {connect.error.message}
        </p>
      ) : null}
      <AskAssistant about={connect.error?.message} />
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel ? (
          <button type="button" onClick={onCancel} className="btn btn--plain">
            {t('Cancel')}
          </button>
        ) : null}
        <button type="submit" disabled={connect.isPending} className="btn btn--secondary">
          {connect.isPending ? t('Connecting…') : t('Connect')}
        </button>
      </div>
    </form>
  )
}

function Disconnect({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const leave = useMutation({
    mutationFn: disconnectGalleryHost,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: GALLERY_HOST_KEY })
      void queryClient.invalidateQueries({ queryKey: ['galleries'] })
      onClose()
    },
  })
  return createPortal(
    <ModalShell
      title={t('Disconnect the gallery host')}
      onClose={onClose}
      closeDisabled={leave.isPending}
      danger
      onPrimary={() => leave.mutate(false)}
      primaryLabel={leave.isPending ? t('Disconnecting…') : t('Take all offline')}
      primaryDisabled={leave.isPending}
    >
      <div className="space-y-3 text-body">
        <p>
          {t(
            'All galleries on the internet go offline at once, and their copies there are deleted. Your photos and the galleries in Arciva stay.'
          )}
        </p>
        <p>
          {t('The server at Fly.io stays, and costs a little, until you delete it there yourself.')}
        </p>
        {leave.error ? (
          <>
            <p role="alert" className="message message--danger">
              {leave.error.message}
            </p>
            <p>
              {t(
                'You can also forget the connection without an answer. Then delete the server at your provider, because the galleries stay public until then.'
              )}
            </p>
            <button
              type="button"
              onClick={() => leave.mutate(true)}
              className="btn btn--danger-plain"
            >
              {t('Forget the connection anyway')}
            </button>
          </>
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
