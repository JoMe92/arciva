import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { withBase } from '../../shared/api/base'
import type { ColorChart } from '../../shared/api/colorProfiles'
import type { ImageHubAsset } from '../../shared/api/hub'
import { ChartFinder } from './ChartFinder'
import { useColorChart } from './useColorChart'

type Edits = { quick_fix?: { film?: object | null } } | null | undefined

/** How the scan was developed in one of its projects. */
const filmOf = (photo: ImageHubAsset) =>
  photo.projects
    ?.map(({ metadata_state }) => (metadata_state?.edits as Edits)?.quick_fix?.film)
    .find(Boolean) ?? null

/** Shows the chart that was found in a photo for the profile of a film. */
export function PairChartDialog({
  photo,
  role,
  onUse,
  onBack,
  onClose,
}: {
  photo: ImageHubAsset
  role: 'camera' | 'picture'
  onUse: (chart: ColorChart) => void
  onBack: () => void
  onClose: () => void
}) {
  const film = role === 'picture' ? filmOf(photo) : null
  const state = useColorChart(photo.asset_id, role, film)
  const { chart, busy } = state
  const notRaw = role === 'camera' && chart?.reading && !chart.raw
  return createPortal(
    <ModalShell
      title="Check the chart"
      subtitle={photo.original_filename}
      wide
      onClose={onClose}
      onPrimary={() => chart && onUse(chart)}
      primaryLabel="Use this chart"
      primaryDisabled={busy || !chart?.reading || Boolean(notRaw)}
      footerLeft={
        <button type="button" onClick={onBack} className="btn btn--plain">
          Another photo
        </button>
      }
    >
      <ChartFinder
        src={withBase(photo.preview_url ?? photo.medium_url ?? photo.thumb_url) ?? ''}
        state={state}
        shows={role === 'camera' ? 'calibration' : 'colors'}
      >
        {notRaw ? (
          <p className="message message--warning">
            Arciva cannot develop this file. Take a RAW photo of a camera that it knows.
          </p>
        ) : null}
        {film ? (
          <p className="field-hint">The negative is developed as in the film studio.</p>
        ) : null}
      </ChartFinder>
    </ModalShell>,
    document.body
  )
}
