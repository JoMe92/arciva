import { useTheme, type ThemePreference } from '../shared/theme'
import SegmentedChoice from './SegmentedChoice'

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** Theme of the application on this device. */
export default function AppearanceSettings() {
  const { preference, setPreference } = useTheme()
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
    </section>
  )
}
