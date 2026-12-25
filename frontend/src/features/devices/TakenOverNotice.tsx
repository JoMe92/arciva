import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchOriginalsPlace } from '../../shared/api/processing'

/** Says why nothing can be changed: another computer is the server now. */
export default function TakenOverNotice() {
  const [hidden, setHidden] = useState(false)
  const { data } = useQuery({
    queryKey: ['originals-place'],
    queryFn: fetchOriginalsPlace,
    refetchInterval: 60_000,
  })
  if (data?.state !== 'taken_over' || hidden) return null
  return (
    <div
      role="alert"
      className="fixed inset-x-4 top-[max(1rem,var(--safe-top))] z-(--layer-notice) mx-auto max-w-md space-y-3 rounded-2xl border border-border bg-surface p-4 text-text shadow-xl"
    >
      <p className="text-body">
        <strong className="block">Another computer has taken over</strong>
        This is the earlier server. You can still look at photos here, but it accepts no changes.
        Open Arciva at its new address.
      </p>
      <button type="button" onClick={() => setHidden(true)} className="btn btn--secondary">
        Only look
      </button>
    </div>
  )
}
