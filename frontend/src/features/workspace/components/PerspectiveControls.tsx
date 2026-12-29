import { useEffect, useRef, type RefObject } from 'react'
import { focusIfLost } from '../../../shared/focus'
import { t } from '../../../shared/i18n'
import TrashIcon from '../../../shared/icons/TrashIcon'
import { formatPercent } from '../../../shared/format'
import { withGuides } from '../perspective/framing'
import type { LineTool } from '../perspective/useLineTool'
import { BarButton } from './BarButton'
import { useEditPanel, useWholeEdits } from './editContext'
import { OldServerNote } from './OldServerNote'
import { SliderControl } from './QuickFixSlider'

const MODES = [
  { mode: 'vertical', label: t('Vertical') },
  { mode: 'horizontal', label: t('Horizontal') },
  { mode: 'both', label: t('Both', undefined, 'directions') },
] as const

/** The button that starts drawing gets the keyboard when it has ended, or the other one. */
function useFocusAfter(active: boolean, start: RefObject<HTMLButtonElement | null>, other = start) {
  const wasActive = useRef(active)
  useEffect(() => {
    if (wasActive.current && !active)
      focusIfLost(start.current?.disabled === false ? start.current : other.current)
    wasActive.current = active
  }, [active, other, start])
}

/**
 * Straightens a photo with lines that lie on it. Everything keeps its place, also before there are
 * lines, so that nothing moves under the finger.
 */
export function PerspectiveControls({ tool }: { tool: LineTool }) {
  const {
    slideWhole,
    sliderEvents,
    disabled: noPhoto,
    cropping,
    compact,
    serverIsOld,
  } = useEditPanel()
  // The frame belongs to the perspective that the photo had when cropping began.
  const disabled = noPhoto || cropping || serverIsOld
  const guides = useWholeEdits((whole) => whole.geometry.guides)
  const { active, mode, lines, full, searching } = tool
  const changeRef = useRef<HTMLButtonElement>(null)
  const modeRef = useRef<HTMLButtonElement>(null)
  // Without lines, "Change lines" cannot be used. On a phone, the bar has the button.
  useFocusAfter(active && !compact, changeRef, modeRef)
  const pressed = active || lines.length > 0
  const set = (change: { strength?: number; aspect?: number }) =>
    slideWhole((prev) =>
      prev.geometry.guides
        ? withGuides(prev, { ...prev.geometry.guides, ...change }, tool.ratio)
        : prev
    )
  const small = 'btn btn--secondary btn--compact min-w-0 px-2'
  return (
    <div className="space-y-3">
      {serverIsOld ? (
        <OldServerNote
          text={t('Lines need an update of the server. What you set by hand works.')}
        />
      ) : null}
      <div role="group" aria-label={t('Straighten')} className="button-pairs">
        {MODES.map(({ mode: own, label }, index) => (
          <button
            ref={index ? undefined : modeRef}
            key={own}
            type="button"
            aria-pressed={pressed && mode === own}
            disabled={disabled}
            onClick={() => (active && mode === own ? tool.close() : tool.chooseMode(own))}
            className={`${small} ${pressed && mode === own ? 'border-text bg-surface-muted' : ''}`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={pressed && mode === 'auto'}
          disabled={disabled || searching}
          onClick={() => void tool.auto()}
          className={`${small} ${pressed && mode === 'auto' ? 'border-text bg-surface-muted' : ''}`}
        >
          {t('Find lines')}
        </button>
      </div>
      <p
        role="status"
        className={`min-h-[3.75em] text-xs leading-tight ${tool.failed ? 'font-semibold text-text' : 'text-text-muted'}`}
      >
        {tool.message}
      </p>
      <div className="button-pairs">
        <button
          type="button"
          disabled={disabled || full}
          onClick={() => tool.addLine('vertical')}
          className={small}
        >
          {t('+ Upright line')}
        </button>
        <button
          type="button"
          disabled={disabled || full}
          onClick={() => tool.addLine('horizontal')}
          className={small}
        >
          {t('+ Level line')}
        </button>
        {/* While drawing, both are in the bar at the lower edge. They keep their place. */}
        <button
          type="button"
          disabled={disabled || !lines.length}
          onClick={tool.removeAll}
          className={`btn btn--plain btn--compact min-w-0 px-2 ${active ? 'invisible' : ''}`}
        >
          {t('Remove lines')}
        </button>
        {/* On a phone, the bar has it. */}
        {compact ? null : (
          <button
            ref={changeRef}
            type="button"
            disabled={disabled || !lines.length}
            onClick={tool.open}
            className={`${small} ${active ? 'invisible' : ''}`}
          >
            {t('Change lines')}
          </button>
        )}
      </div>
      <SliderControl
        label={t('Strength')}
        value={guides?.strength ?? 1}
        min={0}
        max={1.2}
        steps={120}
        initial={1}
        format={(strength) => formatPercent(strength)}
        onChange={(strength) => set({ strength })}
        {...sliderEvents}
        disabled={disabled || lines.length < 2}
      />
      <SliderControl
        label={t('Proportions')}
        value={guides?.aspect ?? 0}
        min={-1}
        max={1}
        onChange={(aspect) => set({ aspect })}
        {...sliderEvents}
        disabled={disabled || lines.length < 2}
      />
      <p className="field-hint">
        {t('“Proportions” makes the photo wider or taller again if straightening has squashed it.')}
      </p>
    </div>
  )
}

/**
 * Ends drawing at the lower edge of the panel, where it stays in sight while the tools scroll.
 * On a phone it is there before, so that nothing moves when it starts.
 */
export function LinesBar({
  tool,
  disabled,
  fixed,
}: {
  tool: LineTool
  disabled: boolean
  /** With little room, it scrolls along with the tools instead of covering them. */
  fixed: boolean
}) {
  const { active, lines } = tool
  const startRef = useRef<HTMLButtonElement>(null)
  useFocusAfter(active, startRef)
  return (
    <div
      role="group"
      aria-label={t('Lines')}
      className={`wide-bar @container flex-shrink-0 border-t border-border bg-surface px-3 py-2 ${fixed ? 'sticky bottom-0 z-10' : ''}`}
    >
      <div className="flex items-center justify-between gap-1">
        {active ? (
          <>
            <BarButton
              label={t('Remove lines')}
              icon={<TrashIcon className="h-5 w-5" />}
              onClick={tool.removeAll}
              disabled={disabled || !lines.length}
            />
            <button type="button" onClick={tool.close} className="btn btn--primary px-4">
              {t('Done')}
            </button>
          </>
        ) : (
          <button
            ref={startRef}
            type="button"
            disabled={disabled}
            onClick={tool.open}
            className="btn btn--secondary w-full px-2"
          >
            {lines.length ? t('Change lines') : t('Draw lines')}
          </button>
        )}
      </div>
    </div>
  )
}
