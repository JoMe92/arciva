import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import Field from '../../components/Field'
import HelpLink from '../../components/HelpLink'
import Section from '../../components/Section'
import SegmentedChoice from '../../components/SegmentedChoice'
import {
  connectGalleryHost,
  disconnectGalleryHost,
  fetchGalleryHost,
  GALLERY_HOST_KEY,
  setUpAtFly,
  type GalleryHost,
} from '../../shared/api/galleryHost'
import { fromServer, rich, t } from '../../shared/i18n'
import LoadFailed from '../../components/LoadFailed'
import AskAssistant from '../agent/AskAssistant'

const STEPS = {
  app: t('Reserving the address…'),
  volume: t('Creating the storage…'),
  machine: t('Starting the server…'),
  start: t('Waiting until it answers. This can take a few minutes…'),
}
const TOKENS = 'https://fly.io/user/personal_access_tokens'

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
  const [way, setWay] = useState<'fly' | 'own'>('fly')
  const [renewing, setRenewing] = useState(false)
  const [leaving, setLeaving] = useState(false)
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
              {t('Choose “On the internet” when you share photos.')}
            </p>
          )}
          <AskAssistant about={data.setup_error ?? data.problem} />
          <div className="flex flex-wrap gap-2">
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
          </div>
        </>
      ) : (
        <>
          <SegmentedChoice
            label={t('Where the gallery host runs')}
            name="gallery-host-way"
            value={way}
            onChange={setWay}
            options={[
              { value: 'fly', label: t('Fly.io') },
              { value: 'own', label: t('Another server') },
            ]}
          />
          {way === 'fly' ? (
            <FlyForm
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
        </>
      )}
      {leaving ? <Disconnect onClose={() => setLeaving(false)} /> : null}
    </Section>
  )
}

function FlyForm({
  known,
  problem,
  onCancel,
  onStarted,
}: {
  known: string | null
  problem: string | null
  onCancel?: () => void
  onStarted: (state: GalleryHost) => void
}) {
  const [token, setToken] = useState('')
  const [name, setName] = useState(
    () => /^https:\/\/([a-z0-9-]+)\.fly\.dev$/.exec(known ?? '')?.[1] ?? proposedName()
  )
  const start = useMutation({
    mutationFn: () => setUpAtFly({ token: token.trim(), name, organisation: 'personal' }),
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
  return (
    <form onSubmit={submit} className="space-y-3">
      <ol className="list-decimal space-y-1 pl-5 text-body">
        <li>
          {rich(
            'Log in at <0>fly.io</0>. You need an account with a way to pay or credit. Without visitors, it costs about 15 cents a month.',
            [
              <a
                href="https://fly.io/dashboard"
                target="_blank"
                rel="noreferrer"
                className="underline"
              />,
            ]
          )}
        </li>
        <li>
          {rich('Create a token under <0>Access Tokens</0>, and copy it.', [
            <a href={TOKENS} target="_blank" rel="noreferrer" className="underline" />,
          ])}
        </li>
        <li>{t('Paste it here. Arciva then sets up everything in your account.')}</li>
      </ol>
      <Field
        label={t('Token of Fly.io')}
        hint={t(
          'Arciva uses it only for the setup, and does not keep it. You can delete it at Fly.io afterwards.'
        )}
      >
        {(field) => (
          <input
            type="password"
            required
            autoComplete="off"
            minLength={20}
            value={token}
            onChange={(event) => setToken(event.target.value)}
            {...field}
          />
        )}
      </Field>
      <Field
        label={t('Name of the address')}
        hint={t(
          'Clients see it in the link: https://{name}.fly.dev. If you have a gallery host already, enter its name.',
          { name: name || '…' }
        )}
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
