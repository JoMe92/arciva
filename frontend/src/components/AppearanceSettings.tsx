import { useTheme, type ThemePreference } from '../shared/theme'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import {
  namedThumbSize,
  setThumbSize,
  THUMB_SIZES,
  useThumbSize,
  type ThumbSize,
} from '../shared/thumbSize'
import SegmentedChoice from './SegmentedChoice'

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

const SIZES: { value: ThumbSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
]

/** Theme and thumbnails of the application on this device. */
export default function AppearanceSettings() {
  const { preference, setPreference } = useTheme()
  const { compact } = useCompactLayout()
  const thumbSize = useThumbSize()
  return (
    <section className="space-y-3">
      <h3 className="text-[15px] font-semibold">Appearance</h3>
      <SegmentedChoice
        label="Appearance"
        name="appearance"
        options={OPTIONS}
        value={preference}
        onChange={setPreference}
      />
      {preference === 'system' ? (
        <p className="text-[13px] text-[var(--text-muted,#6B645B)]">Follows this device.</p>
      ) : null}
      {compact ? (
        <>
          <h4 className="pt-1 text-[14px] font-semibold">Thumbnails</h4>
          <SegmentedChoice
            label="Thumbnails"
            name="thumbnails"
            options={SIZES}
            value={namedThumbSize(thumbSize)}
            onChange={(size) => setThumbSize(THUMB_SIZES[size])}
          />
          <p className="text-[13px] text-[var(--text-muted,#6B645B)]">
            Or pinch with two fingers on the photos.
          </p>
        </>
      ) : null}
    </section>
  )
}
