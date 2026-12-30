/** Which color may be on which, and the contrast it needs: 4.5 for text, 3 for shapes. */
export type ColorPair = { on: string; below: string; min: 4.5 | 3; use: string }

const onSurfaces = (on: string, use: string, min: 4.5 | 3 = 4.5): ColorPair[] =>
  ['--surface', '--surface-subtle'].map((below) => ({ on, below, min, use }))

// Controls also sit in groups such as the HSL panel and in rows under the pointer.
const onControlSurfaces = (on: string, use: string): ColorPair[] => [
  ...onSurfaces(on, use, 3),
  { on, below: '--surface-muted', min: 3, use },
  { on, below: '--surface-hover', min: 3, use },
]

export const COLOR_PAIRS: ColorPair[] = [
  ...onSurfaces('--text', 'Text'),
  { on: '--text', below: '--surface-hover', min: 4.5, use: 'Row under the pointer' },
  { on: '--text', below: '--surface-muted', min: 4.5, use: 'Chosen segment' },
  { on: '--primary', below: '--surface-muted', min: 3, use: 'Edge of the chosen segment' },
  ...onSurfaces('--text-muted', 'Secondary text'),
  { on: '--text-muted', below: '--surface-hover', min: 4.5, use: 'Secondary text in a row' },
  { on: '--text-muted', below: '--surface-muted', min: 4.5, use: 'Badge' },
  { on: '--surface', below: '--text', min: 4.5, use: 'Notice' },
  { on: '--primary-contrast', below: '--primary', min: 4.5, use: 'Main action' },
  { on: '--primary-contrast', below: '--primary-strong', min: 4.5, use: 'Main action, pressed' },
  ...onSurfaces('--primary', 'Stars, progress, marks', 3),
  ...onControlSurfaces('--field-border', 'Field outline'),
  ...onControlSurfaces('--slider-track', 'Slider track'),
  ...onControlSurfaces('--slider-fill', 'Slider fill and thumb'),
  { on: '--slider-fill', below: '--slider-track', min: 3, use: 'Value on the slider track' },
  ...onSurfaces('--danger', 'Delete, errors'),
  { on: '--danger', below: '--danger-surface', min: 4.5, use: 'Error message' },
  { on: '--on-photo', below: '--danger-fill', min: 4.5, use: 'Final delete' },
  { on: '--warning-text', below: '--warning-surface', min: 4.5, use: 'Warning' },
  { on: '--success-text', below: '--success-surface', min: 4.5, use: 'Success' },
  { on: '--on-state', below: '--success', min: 4.5, use: 'Pick, badge' },
  { on: '--on-state', below: '--warning', min: 4.5, use: 'Badge' },
  ...onSurfaces('--ai', 'Suggestions of the AI'),
  { on: '--on-photo', below: '--photo-backdrop', min: 4.5, use: 'Text in the photo viewer' },
  ...onSurfaces('--focus', 'Focus ring', 3),
  { on: '--focus', below: '--surface-hover', min: 3, use: 'Focus in a menu' },
  { on: '--focus', below: '--danger-surface', min: 3, use: 'Focus on a destructive command' },
]

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Contrast of two colors such as `#9d6343`, as defined by WCAG 2.2. */
export const contrast = (one: string, other: string) => {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b)
  return (light + 0.05) / (dark + 0.05)
}
