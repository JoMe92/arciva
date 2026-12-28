import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { AgentPhoto } from '../../shared/api/agent'
import { fetchPhotoPart, getAsset } from '../../shared/api/assets'
import { withBase } from '../../shared/api/base'
import { useCompactLayout } from '../../shared/hooks/useCompactLayout'
import { uncoverPage } from './agentSize'
import { useDialogInTheWay } from './useAgent'
import { t } from '../../shared/i18n'
import { formatNumber } from '../../shared/format'

const SHOWN = 6
const IN_A_ROW = 3
const WHOLE = { x: 0, y: 0, width: 1, height: 1, photo_width: 480 }

const asUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

/** The photo as it is now, with its adjustments in the project. */
const useFinishedPhoto = ({ id, project_id }: AgentPhoto) =>
  useQuery({
    queryKey: ['agent-photo', id, project_id],
    queryFn: async ({ signal }) => {
      const detail = await getAsset(id, { projectId: project_id ?? undefined })
      const edits = detail.metadata_state?.edits?.quick_fix
      const url = edits
        ? await asUrl(await fetchPhotoPart(id, { ...WHOLE, adjustments: edits }, signal))
        : withBase(detail.thumb_url)
      return { name: detail.original_filename, url }
    },
    staleTime: 60_000,
    retry: false,
  }).data

function Thumb({ photo, more, blocked }: { photo: AgentPhoto; more: number; blocked: boolean }) {
  const { name = t('photo'), url } = useFinishedPhoto(photo) ?? {}
  const navigate = useNavigate()
  const { compact } = useCompactLayout()
  const show = () => {
    uncoverPage(compact)
    const workspace = { panel: 'photos', photoOpen: !more }
    if (photo.project_id) {
      void navigate(`/projects/${photo.project_id}`, {
        state: { workspace, photo: more ? undefined : photo.id },
      })
    } else {
      void navigate('/library', { state: more ? undefined : { photo: photo.id } })
    }
  }
  return (
    <button
      type="button"
      onClick={show}
      disabled={blocked}
      aria-label={more ? t('Show {more} more photos', { more }) : t('Open {name}', { name })}
      className="relative aspect-square overflow-hidden rounded-xl bg-[var(--surface-placeholder,#F3EBDD)]"
    >
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}
      {more ? (
        <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-[15px] font-semibold text-white">
          +{formatNumber(more)}
        </span>
      ) : null}
    </button>
  )
}

/** short: a single row on a phone, so that a question and its buttons are in sight at once. */
export default function AgentPhotos({
  photos,
  count,
  short,
}: {
  photos: AgentPhoto[]
  count: number
  short?: boolean
}) {
  const { compact } = useCompactLayout()
  const inTheWay = useDialogInTheWay()
  if (!photos.length) return null
  const shown = photos.slice(0, short && compact ? IN_A_ROW : SHOWN)
  const hidden = count - shown.length
  return (
    <div className="space-y-1">
      <div className={`grid gap-1.5 ${shown.length === 1 ? 'max-w-[220px]' : 'grid-cols-3'}`}>
        {shown.map((photo, index) => (
          <Thumb
            key={photo.id}
            photo={photo}
            more={hidden && index === shown.length - 1 ? hidden + 1 : 0}
            blocked={Boolean(inTheWay)}
          />
        ))}
      </div>
      {inTheWay ? (
        <p className="field-hint">
          {t('To open the photos, close “{dialog}” first.', { dialog: inTheWay })}
        </p>
      ) : null}
    </div>
  )
}
