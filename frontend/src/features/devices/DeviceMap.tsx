import type { ComponentType, SVGProps } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { DevicesOverview } from '../../shared/api/helpers'
import { fetchHomeStorage, HOME_KEY } from '../../shared/api/homeStorage'
import { fetchOriginalsPlace } from '../../shared/api/processing'
import { ComputerIcon, DriveIcon, ServerIcon } from './icons'
import StateSign from './StateSign'
import type { Tone } from './words'

type Part = {
  Icon: ComponentType<SVGProps<SVGSVGElement>>
  role: string
  name: string
  word: string
  tone: Tone
}

function helpersPart({ helpers }: DevicesOverview): Omit<Part, 'Icon' | 'role'> {
  const there = helpers.filter(({ state }) => state === 'working' || state === 'ready')
  const name = helpers.length === 1 ? helpers[0].name : `${helpers.length || 'No'} computers`
  if (!helpers.length) return { name: 'None yet', word: 'Not connected', tone: 'quiet' }
  if (!there.length) return { name, word: 'None is ready', tone: 'quiet' }
  const busy = there.some(({ state }) => state === 'working')
  const word = busy ? 'Working' : 'Ready'
  return {
    name,
    word: helpers.length > 1 ? `${there.length} of ${helpers.length} ready` : word,
    tone: 'good',
  }
}

/** Where the photos are, who looks after them, and who helps. */
export default function DeviceMap({ data }: { data: DevicesOverview }) {
  const { data: place } = useQuery({
    queryKey: ['originals-place'],
    queryFn: fetchOriginalsPlace,
    // Somebody may be plugging in the drive.
    refetchInterval: 10_000,
  })
  const { data: home, isPending } = useQuery({ queryKey: HOME_KEY, queryFn: fetchHomeStorage })
  const nas = home?.agents.find(({ is_main, state }) => is_main && state !== 'unconfirmed')
  const isHome = nas?.state === 'connected' || nas?.state === 'full'
  const isThere = !place || place.state === 'connected'
  const word = place?.state === 'taken_over' ? 'Used by another server' : 'Not connected'
  const works = data.work.some((work) => work.in_work_here)
  // Not "On the server" for a moment, although the photos are at home.
  const unknown: Part = {
    Icon: DriveIcon,
    role: 'Photos',
    name: '…',
    word: 'Loading',
    tone: 'quiet',
  }
  const originals: Part = nas
    ? {
        Icon: DriveIcon,
        role: 'Photos at home',
        name: nas.name,
        word: isHome ? 'Connected' : 'Not connected',
        tone: isHome ? 'good' : 'warning',
      }
    : {
        Icon: DriveIcon,
        role: 'Photos',
        name: place?.chosen ? 'Drive of its own' : 'On the server',
        word: isThere ? 'Connected' : word,
        tone: isThere ? 'good' : 'warning',
      }
  const parts: Part[] = [
    isPending ? unknown : originals,
    {
      Icon: ServerIcon,
      role: 'Server',
      name: data.name || 'This server',
      word: works ? 'Working' : 'Ready',
      tone: 'good',
    },
    { Icon: ComputerIcon, role: 'Helpers', ...helpersPart(data) },
  ]
  return (
    <ul aria-label="How your devices work together" className="device-map">
      {parts.map(({ Icon, role, name, word, tone }) => (
        <li
          key={role}
          className="flex min-w-0 items-center gap-3 rounded-card border border-border bg-surface p-4"
        >
          <Icon className="h-7 w-7 shrink-0 text-text-muted" />
          <div className="min-w-0">
            <p className="text-caption text-text-muted">{role}</p>
            <p className="truncate text-body font-semibold" title={name}>
              {name}
            </p>
            <StateSign word={word} tone={tone} />
          </div>
        </li>
      ))}
    </ul>
  )
}
