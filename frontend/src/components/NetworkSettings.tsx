import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import { changeNetworkAccess, fetchNetworkAccess, type NetworkScope } from '../shared/api/network'
import { t } from '../shared/i18n'

const KEY = ['network-access']

const CHOICES: { scope: NetworkScope | null; name: string; hint: string }[] = [
  { scope: null, name: t('Only this computer'), hint: t('Other devices cannot open Arciva.') },
  {
    scope: 'tailscale',
    name: t('My devices with Tailscale'),
    hint: t('Encrypted, also on the way. Needs the free app Tailscale on both devices.'),
  },
  {
    scope: 'home',
    name: t('This home network'),
    hint: t(
      'Not encrypted: others in this network can read your password and your photos. Arciva closes as soon as this computer is in another network.'
    ),
  },
]

/** Opens the desktop application to phones and other computers. */
export default function NetworkSettings() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { data } = useQuery({ queryKey: KEY, queryFn: fetchNetworkAccess })
  const change = useMutation({
    mutationFn: changeNetworkAccess,
    onSuccess: (state) => queryClient.setQueryData(KEY, state),
  })
  if (!data?.available || !user?.is_owner) return null
  const chosen = data.enabled ? data.scope : null
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">{t('Phone and other devices')}</h3>
      <fieldset disabled={change.isPending} className="space-y-1">
        <legend className="field-hint mb-2">{t('Who can open Arciva while it runs here')}</legend>
        {CHOICES.map(({ scope, name, hint }) => (
          <label key={name} className="flex min-h-control items-start gap-3 py-1.5 text-body">
            <input
              type="radio"
              name="network-scope"
              checked={chosen === scope}
              onChange={() => change.mutate(scope)}
              className="mt-1 h-4 w-4 shrink-0 accent-primary"
            />
            <span>
              {name}
              <span className="field-hint block">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {data.enabled ? (
        data.urls.length ? (
          <div className="space-y-1">
            <p className="field-hint">
              {t('Open this address in the browser of the other device, and log in:')}
            </p>
            {data.urls.map((url) => (
              <p key={url} className="select-all break-all font-mono text-body">
                {url}
              </p>
            ))}
          </div>
        ) : (
          <p className="message message--warning">
            {data.scope === 'tailscale'
              ? t('Tailscale does not run on this computer at the moment.')
              : t(
                  'This computer is not in the home network that you chose. To use another one, choose it again there.'
                )}
          </p>
        )
      ) : null}
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
    </section>
  )
}
