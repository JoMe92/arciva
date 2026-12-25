import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchHelpers, HELPERS_KEY, type DevicesOverview } from '../../shared/api/helpers'
import { useAuth } from '../auth/AuthContext'

function summary({ helpers }: DevicesOverview) {
  if (!helpers.length) return 'This server does all the work itself. A faster computer can help it.'
  const there = helpers.filter(({ state }) => state === 'working' || state === 'ready').length
  if (helpers.length === 1)
    return `${helpers[0].name} helps this server${there ? '.' : ', but is not ready at the moment.'}`
  return `${helpers.length} computers help this server. ${there} of them ${there === 1 ? 'is' : 'are'} ready.`
}

/** The way to the page about the devices, with what matters most. */
export default function DevicesSettings({ onLeave }: { onLeave: () => void }) {
  const { user } = useAuth()
  const { data } = useQuery({
    queryKey: HELPERS_KEY,
    queryFn: fetchHelpers,
    enabled: Boolean(user?.is_owner),
  })
  if (!user?.is_owner) return null
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-subhead">Devices</h3>
      <p className="field-hint">{data ? summary(data) : 'Which computers work for this server.'}</p>
      <Link to="/devices" onClick={onLeave} className="btn btn--secondary">
        Show devices
      </Link>
    </section>
  )
}
