import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { changeNetworkAccess, fetchNetworkAccess } from '../shared/api/network'

const KEY = ['network-access']

/** Opens the desktop application to phones and other computers. */
export default function NetworkSettings() {
  const queryClient = useQueryClient()
  const { data } = useQuery({ queryKey: KEY, queryFn: fetchNetworkAccess })
  const change = useMutation({
    mutationFn: changeNetworkAccess,
    onSuccess: (state) => queryClient.setQueryData(KEY, state),
  })
  if (!data?.available) return null
  return (
    <section className="space-y-3 border-t border-[var(--border,#E1D3B9)] pt-5">
      <h3 className="text-[15px] font-semibold">Phone and other devices</h3>
      <label className="flex min-h-11 items-center gap-3 text-[14px]">
        <input
          type="checkbox"
          role="switch"
          className="h-5 w-5 accent-[var(--primary,#A56A4A)]"
          checked={data.enabled}
          disabled={change.isPending}
          onChange={(event) => change.mutate(event.target.checked)}
        />
        Reachable in this network
      </label>
      {data.enabled ? (
        <div className="space-y-1 text-[13px] text-[var(--text-muted,#6B645B)]">
          <p>Open this address in the browser of the other device, and log in:</p>
          {data.urls.map((url) => (
            <p key={url} className="select-all font-mono text-[14px] text-[var(--text,#1F1E1B)]">
              {url}
            </p>
          ))}
          {data.urls.length ? null : <p>This computer is in no network at the moment.</p>}
          <p>
            Only while Arciva is open. The connection is not encrypted, so use it only in a network
            you trust.
          </p>
        </div>
      ) : (
        <p className="text-[13px] text-[var(--text-muted,#6B645B)]">
          Only this computer can open Arciva.
        </p>
      )}
      {change.error ? (
        <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
          {change.error.message}
        </p>
      ) : null}
    </section>
  )
}
