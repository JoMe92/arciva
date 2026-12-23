import { useTheme, type ThemePreference } from '../shared/theme'

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

/** Theme of the application on this device. */
export default function AppearanceSettings() {
  const { preference, setPreference } = useTheme()
  return (
    <fieldset className="space-y-3">
      <legend className="text-[15px] font-semibold">Appearance</legend>
      <div className="grid max-w-sm grid-cols-3 rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface-subtle,#FBF7EF)] p-1">
        {OPTIONS.map(({ value, label }) => (
          <label
            key={value}
            className="flex h-11 cursor-pointer items-center justify-center rounded-full text-[14px] text-[var(--text-muted,#6B645B)] has-checked:bg-[var(--primary,#A56A4A)] has-checked:font-semibold has-checked:text-[var(--primary-contrast,#FFFFFF)] has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--focus-ring,#C78772)]"
          >
            <input
              type="radio"
              name="appearance"
              value={value}
              checked={preference === value}
              onChange={() => setPreference(value)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
      {preference === 'system' ? (
        <p className="text-[13px] text-[var(--text-muted,#6B645B)]">Follows this device.</p>
      ) : null}
    </fieldset>
  )
}
