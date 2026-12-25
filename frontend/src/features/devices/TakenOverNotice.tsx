import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PageNotice } from '../../components/PageNotices'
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
    <PageNotice
      urgent
      title="Another computer has taken over"
      onClose={() => setHidden(true)}
      actions={
        <button
          type="button"
          onClick={() => setHidden(true)}
          className="btn btn--secondary btn--compact"
        >
          Only look
        </button>
      }
    >
      This is the earlier server. You can still look at photos here, but it accepts no changes. Open
      Arciva at its new address.
    </PageNotice>
  )
}
