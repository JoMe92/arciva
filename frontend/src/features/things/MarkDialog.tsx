import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import SegmentedChoice from '../../components/SegmentedChoice'
import { getAsset } from '../../shared/api/assets'
import { withBase } from '../../shared/api/base'
import { markThing, type RecognitionState, type Thing } from '../../shared/api/things'
import { refreshThings } from './keys'
import { thingName } from './names'
import { t } from '../../shared/i18n'

type Kind = 'thing' | 'person'

/** Finds what the user points at, if the models did not see it. */
export default function MarkDialog({
  assetId,
  known,
  recognition,
  onMarked,
  onClose,
}: {
  assetId: string
  known: Thing[]
  recognition: RecognitionState
  onMarked: (thing: Thing) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<Kind>(recognition.things ? 'thing' : 'person')
  const { data: photo } = useQuery({
    queryKey: ['asset-detail', assetId],
    queryFn: () => getAsset(assetId),
  })
  const mark = useMutation({
    mutationFn: (place: { x: number; y: number }) => markThing(assetId, { ...place, kind }),
    onSuccess: async (thing) => {
      await refreshThings(queryClient)
      onMarked(thing)
    },
  })
  const src = withBase(photo?.preview_url ?? photo?.thumb_url)

  return createPortal(
    <div onKeyDown={(event) => event.stopPropagation()}>
      <ModalShell title={t('Mark something')} onClose={onClose}>
        <div className="space-y-3">
          {recognition.things && recognition.people ? (
            <SegmentedChoice
              name="kind-of-thing"
              label={t('What is it?')}
              options={[
                { value: 'thing', label: t('Animal or thing') },
                { value: 'person', label: t('Person') },
              ]}
              value={kind}
              onChange={setKind}
            />
          ) : null}
          <p role="status" className="text-footnote text-text-muted">
            {mark.isPending
              ? t('Looking for its outline. This takes a few seconds…')
              : t('Click on it in the photo. What is framed was found already.')}
          </p>
          {src ? (
            <button
              type="button"
              aria-label={t('Choose a place in the photo. The keyboard takes its middle.')}
              disabled={mark.isPending}
              onClick={(event) => {
                const area = event.currentTarget.getBoundingClientRect()
                // A key has no place.
                const at = (value: number, size: number) =>
                  event.detail && size ? Math.min(1, Math.max(0, value / size)) : 0.5
                mark.mutate({
                  x: at(event.clientX - area.left, area.width),
                  y: at(event.clientY - area.top, area.height),
                })
              }}
              className="relative mx-auto block w-fit cursor-crosshair overflow-hidden rounded-tile disabled:opacity-60"
            >
              <img src={src} alt="" className="block max-h-[60dvh] max-w-full" />
              {known.map((thing) => (
                <span
                  key={thing.id}
                  aria-hidden="true"
                  title={thingName(thing)}
                  className="pointer-events-none absolute rounded-tile border-2 border-on-photo shadow-raised"
                  style={{
                    left: `${thing.box[0] * 100}%`,
                    top: `${thing.box[1] * 100}%`,
                    width: `${thing.box[2] * 100}%`,
                    height: `${thing.box[3] * 100}%`,
                  }}
                />
              ))}
            </button>
          ) : null}
          {mark.error ? (
            <p role="alert" className="field-error">
              {mark.error.message}
            </p>
          ) : null}
        </div>
      </ModalShell>
    </div>,
    document.body
  )
}
