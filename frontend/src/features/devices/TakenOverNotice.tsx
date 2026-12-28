import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PageNotice } from '../../components/PageNotices'
import { fetchOriginalsPlace } from '../../shared/api/processing'
import { t } from '../../shared/i18n'
import { canDo } from '../../shared/library'

/** Says why nothing can be changed: another computer is the server now. */
export default function TakenOverNotice() {
  const [hidden, setHidden] = useState(false)
  const { data } = useQuery({
    queryKey: ['originals-place'],
    queryFn: fetchOriginalsPlace,
    enabled: canDo('server'),
    refetchInterval: 60_000,
  })
  if (data?.state !== 'taken_over' || hidden) return null
  return (
    <PageNotice
      urgent
      title={t('Another computer has taken over')}
      onClose={() => setHidden(true)}
    >
      {t(
        'This is the earlier server. You can still look at photos here, but it accepts no changes. Open Arciva at its new address.'
      )}
    </PageNotice>
  )
}
