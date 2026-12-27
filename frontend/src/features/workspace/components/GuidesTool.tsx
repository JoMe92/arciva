import { t } from '../../../shared/i18n'
import { MAX_GUIDES, type Guide } from '../layers/guides'
import type { LocalEdits } from '../layers/useLocalEdits'

/** New lines stand beside each other, so that each can be reached. */
function newLine(guides: Guide[], upright: boolean): Guide {
  const place = guides.filter((guide) => guide.upright === upright).length % 2 ? 0.7 : 0.3
  return upright
    ? { from: [place, 0.25], to: [place, 0.75], upright }
    : { from: [0.25, place], to: [0.75, place], upright }
}

/** Makes edges of the photo upright or level, with lines that the user puts along them. */
export function GuidesTool({
  local,
  ratio,
  disabled,
}: {
  local: LocalEdits
  /** Width / height of the whole photo. */
  ratio: number
  disabled: boolean
}) {
  if (local.tool?.type !== 'guides')
    return (
      <div className="space-y-1">
        <button
          type="button"
          disabled={disabled}
          onClick={() => local.selectTool({ type: 'guides' })}
          className="btn btn--secondary btn--compact w-full"
        >
          {t('Align with lines')}
        </button>
        <p className="field-hint">
          {t('Straightens buildings and horizons with lines that you draw on the photo.')}
        </p>
      </div>
    )
  const { guides } = local
  const full = guides.length >= MAX_GUIDES
  return (
    <section
      aria-label={t('Align with lines')}
      className="space-y-2 rounded-lg border border-text bg-surface-muted p-3"
    >
      <p role="status" className="text-xs">
        {guides.length === 0
          ? t('Draw a line on the photo along an edge that should be upright or level.')
          : guides.length === 1
            ? t(
                'The photo is turned. A second line of the same kind also corrects the perspective.'
              )
            : t('Drag the ends of the lines to adjust them.')}
      </p>
      <div role="group" aria-label={t('New line')} className="grid grid-cols-2 gap-2">
        {([true, false] as const).map((upright) => (
          <button
            key={String(upright)}
            type="button"
            disabled={disabled || full}
            onClick={() => local.setGuides([...guides, newLine(guides, upright)], ratio)}
            className="btn btn--secondary btn--compact"
          >
            {upright ? t('+ Upright') : t('+ Level')}
          </button>
        ))}
      </div>
      <div className="flex justify-between gap-2">
        <button
          type="button"
          disabled={!guides.length}
          onClick={() => local.setGuides([], ratio)}
          className="btn btn--plain btn--compact"
        >
          {t('Remove lines')}
        </button>
        <button
          type="button"
          onClick={() => local.selectTool(null)}
          className="btn btn--primary btn--compact"
        >
          {t('Done')}
        </button>
      </div>
    </section>
  )
}
