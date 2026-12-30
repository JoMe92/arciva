import { useId } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import { changeNetworkAccess, fetchNetworkAccess, type NetworkScope } from '../shared/api/network'
import { t } from '../shared/i18n'
import OptionCards, { type OptionCard } from './OptionCards'
import Section from './Section'

const KEY = ['network-access']

/** The radio buttons need a text for "nobody else". */
const OFF = 'off'

const CHOICES: OptionCard<NetworkScope | typeof OFF>[] = [
  { value: OFF, title: t('Only this computer'), text: t('Other devices cannot open Arciva.') },
  {
    value: 'tailscale',
    title: t('My devices with Tailscale'),
    text: t('Encrypted, also on the way. Needs the free app Tailscale on both devices.'),
  },
  {
    value: 'home',
    title: t('This home network'),
    text: t(
      'Not encrypted: others in this network can read your password and your photos. Arciva closes as soon as this computer is in another network.'
    ),
  },
]

/** Opens the desktop application to phones and other computers. */
export default function NetworkSettings() {
  const warningId = useId()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { data } = useQuery({ queryKey: KEY, queryFn: fetchNetworkAccess })
  const change = useMutation({
    mutationFn: changeNetworkAccess,
    onSuccess: (state) => queryClient.setQueryData(KEY, state),
  })
  if (!data?.available || !user?.is_owner) return null
  const chosen = data.enabled ? (data.scope ?? OFF) : OFF
  return (
    <Section
      title={t('Phone and other devices')}
      hint={t('Who can open Arciva while it runs here')}
    >
      <OptionCards
        legend={t('Who can open Arciva while it runs here')}
        legendHidden
        name="network-scope"
        options={CHOICES}
        value={chosen}
        disabled={change.isPending}
        onChange={(scope) => change.mutate(scope === OFF ? null : scope)}
      />
      {data.enabled && data.urls.length > 0 ? (
        <div role="status" className="space-y-1">
          <p className="text-footnote text-text-muted">
            {t('Open this address in the browser of the other device, and log in:')}
          </p>
          {data.urls.map((url) => (
            <p key={url} className="select-all break-all font-mono text-body">
              {url}
            </p>
          ))}
        </div>
      ) : chosen === 'home' ? (
        <div className="message message--warning space-y-2">
          <p id={warningId}>
            {t(
              'Other devices cannot reach Arciva. Connect to your home network or allow access here if you trust everyone on this network.'
            )}
          </p>
          <button
            type="button"
            className="btn btn--secondary"
            aria-describedby={warningId}
            disabled={change.isPending}
            onClick={() => change.mutate('home')}
          >
            {change.isPending && change.variables === 'home'
              ? t('Allowing access…')
              : t('Allow access on this network')}
          </button>
        </div>
      ) : chosen === 'tailscale' ? (
        <p className="message message--warning">
          {t('Tailscale does not run on this computer at the moment.')}
        </p>
      ) : null}
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
    </Section>
  )
}
