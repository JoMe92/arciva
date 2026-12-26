import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import List, { ListItem } from '../../components/List'
import ModalShell from '../../components/modals/ModalShell'
import {
  changeHelping,
  fetchHelping,
  HELPING_KEY,
  startHelping,
  stopHelping,
  type Helping,
} from '../../shared/api/helpers'
import { readConnectLink } from './connectLink'
import HelpingHours from './HelpingHours'
import StateSign from './StateSign'
import { HELPING_STATES, photos } from './words'
import { fromServer, rich, t } from '../../shared/i18n'

function ConnectForm({ data }: { data: Helping }) {
  const queryClient = useQueryClient()
  const [server, setServer] = useState('')
  const [code, setCode] = useState('')
  const connect = useMutation({
    mutationFn: startHelping,
    onSuccess: (state) => queryClient.setQueryData(HELPING_KEY, state),
  })
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        connect.mutate({
          server,
          code,
          name: String(form.get('name')),
          with_computer: form.get('with_computer') === 'on',
        })
      }}
    >
      <p className="text-body">
        {t(
          'Does your library live on another Arciva, such as a small server that is always on? This computer can do the work that takes long there, whenever it is on.'
        )}
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-body">
        <li>{t('Open the other Arciva, and there Settings → Devices.')}</li>
        <li>{t('Choose “Connect a computer”.')}</li>
        <li>{t('Enter here what it shows, or paste the link.')}</li>
      </ol>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field-label sm:col-span-2">
          {t('Address or link')}
          <input
            required
            className="field"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="url"
            placeholder="http://192.168.1.5:8000"
            value={server}
            onChange={(event) => {
              const link = readConnectLink(event.target.value)
              setServer(link?.server ?? event.target.value)
              if (link) setCode(link.code)
            }}
          />
        </label>
        <label className="field-label">
          {t('Code')}
          <input
            required
            className="field font-mono uppercase"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="ABCD-EFGH"
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </label>
        <label className="field-label">
          {t('Name of this computer')}
          <input required name="name" maxLength={50} defaultValue={data.name} className="field" />
        </label>
      </div>
      <label className="flex min-h-control cursor-pointer items-center gap-3 text-body">
        <input
          type="checkbox"
          name="with_computer"
          defaultChecked
          className="h-5 w-5 shrink-0 accent-primary"
        />
        {t('Also help while this window is closed, from the start of the computer')}
      </label>
      {connect.error ? (
        <p role="alert" className="field-error">
          {connect.error.message}
        </p>
      ) : null}
      <button type="submit" className="btn btn--secondary" disabled={connect.isPending}>
        {connect.isPending ? t('Connecting…') : t('Connect')}
      </button>
    </form>
  )
}

function Connected({ data, onEnded }: { data: Helping; onEnded: (knows: boolean) => void }) {
  const queryClient = useQueryClient()
  const [asking, setAsking] = useState(false)
  const change = useMutation({
    mutationFn: changeHelping,
    onSuccess: (state) => queryClient.setQueryData(HELPING_KEY, state),
  })
  const end = useMutation({
    mutationFn: stopHelping,
    onSuccess: ({ server_knows }) => {
      setAsking(false)
      onEnded(server_knows)
      return queryClient.invalidateQueries({ queryKey: HELPING_KEY })
    },
  })
  const { word, tone, hint } = HELPING_STATES[data.state ?? 'connecting']
  const wanted = change.isPending ? change.variables : {}
  const explanation =
    data.state === 'outdated'
      ? data.server_version === data.version
        ? t('Its program was built differently. Install the same package of Arciva on both.')
        : t(
            'The other Arciva has version {server_version}, this one has {version}. Install the same version on both.',
            { server_version: data.server_version, version: data.version }
          )
      : data.active
        ? hint
        : t('This computer does not help at the moment.')
  const card =
    data.graphics_state === 'used'
      ? t('In use: {graphics_note}', { graphics_note: fromServer(data.graphics_note ?? '') })
      : data.graphics_state === 'unusable'
        ? t('{graphics_note} The processor does it instead.', {
            graphics_note: fromServer(data.graphics_note ?? ''),
          })
        : t('Recognises people and things faster. It is tried with the first photo.')
  const switches = [
    {
      key: 'active',
      name: t('Help'),
      text: t('Goes on while this window is closed. The computer stays awake while it works.'),
      checked: wanted.active ?? data.active,
    },
    {
      key: 'with_computer',
      name: t('Start with the computer'),
      text: t('Helps as soon as you have signed in, without opening Arciva.'),
      checked: wanted.with_computer ?? data.with_computer,
    },
    {
      key: 'graphics',
      name: t('Use the graphics card'),
      text: data.graphics ? card : t('Recognises people and things faster. New, so off at first.'),
      checked: wanted.graphics ?? data.graphics,
    },
  ] as const
  return (
    <div className="space-y-3">
      <div>
        <p className="break-words text-body">
          {rich('Helps <0>{server}</0> as {name}', [<strong className="break-all" />], {
            server: data.server,
            name: data.name,
          })}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-footnote text-text-muted">
          <StateSign word={word} tone={tone} />
          <span className="tabular-nums">
            {data.in_work
              ? data.failed
                ? t('{value} in work · {value2} done since the last start · {failed} failed', {
                    value: photos(data.in_work),
                    value2: photos(data.done),
                    failed: data.failed,
                  })
                : t('{value} in work · {value2} done since the last start', {
                    value: photos(data.in_work),
                    value2: photos(data.done),
                  })
              : data.failed
                ? t('{value} done since the last start · {failed} failed', {
                    value: photos(data.done),
                    failed: data.failed,
                  })
                : t('{value} done since the last start', { value: photos(data.done) })}
          </span>
        </p>
        {explanation ? <p className="field-hint mt-1">{explanation}</p> : null}
        {data.active && data.paused ? (
          <button
            type="button"
            className="btn btn--secondary btn--compact mt-2"
            disabled={change.isPending}
            onClick={() => change.mutate({ paused: false })}
          >
            {t('Go on')}
          </button>
        ) : null}
      </div>
      {data.problem ? (
        <p className="message message--warning break-words">
          {t('Last problem: {problem}', { problem: fromServer(data.problem) })}
        </p>
      ) : null}
      <List bare>
        {switches.map(({ key, name, text, checked }) => (
          <ListItem key={key}>
            <label className="flex min-h-control cursor-pointer items-center justify-between gap-4 py-2 text-body">
              <span>
                {name}
                <span className="field-hint block">{text}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="switch"
                disabled={change.isPending}
                checked={checked}
                onChange={(event) => change.mutate({ [key]: event.target.checked })}
              />
            </label>
          </ListItem>
        ))}
        <ListItem>
          <HelpingHours
            hours={wanted.hours === undefined ? data.hours : wanted.hours}
            disabled={change.isPending}
            onChange={(hours) => change.mutate({ hours })}
          />
        </ListItem>
      </List>
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
      <button type="button" className="btn btn--danger-plain" onClick={() => setAsking(true)}>
        {t('End the connection…')}
      </button>
      {asking ? (
        <ModalShell
          title={t('End the connection?')}
          onClose={() => setAsking(false)}
          onPrimary={() => end.mutate()}
          primaryLabel={t('End the connection')}
          primaryDisabled={end.isPending}
          danger
        >
          <p className="text-body">
            {t(
              'This computer does not help {server} any more. No photo is lost. To connect it again, you need a new code.',
              { server: data.server }
            )}
          </p>
          {end.error ? (
            <p role="alert" className="field-error mt-2">
              {end.error.message}
            </p>
          ) : null}
        </ModalShell>
      ) : null}
    </div>
  )
}

/** This computer as a helper of another Arciva. Only the desktop application has it. */
export default function HelpAnother() {
  const [serverKnows, setServerKnows] = useState(true)
  const { data } = useQuery({
    queryKey: HELPING_KEY,
    queryFn: fetchHelping,
    refetchInterval: ({ state }) => (state.data?.connected ? 3_000 : false),
  })
  if (!data?.available) return null
  return (
    <section className="space-y-3">
      <h2 className="text-title2">{t('Help another Arciva')}</h2>
      <div className="space-y-4 rounded-card border border-border bg-surface p-4">
        {data.removed ? (
          <p role="status" className="message">
            {t('The other Arciva has removed this computer. You can connect it again.')}
          </p>
        ) : null}
        {!serverKnows && !data.connected ? (
          <p role="status" className="message message--warning">
            {t('The other Arciva did not answer. Remove this computer there as well.')}
          </p>
        ) : null}
        {data.connected ? (
          <Connected data={data} onEnded={setServerKnows} />
        ) : (
          <ConnectForm data={data} />
        )}
      </div>
    </section>
  )
}
