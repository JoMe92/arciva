import { useTheme, type ThemePreference } from '../shared/theme'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import {
  namedThumbSize,
  setThumbSize,
  THUMB_SIZES,
  useThumbSize,
  type ThumbSize,
} from '../shared/thumbSize'
import { setPhotoGround, usePhotoGround, type PhotoGround } from '../shared/photoGround'
import Section from './Section'
import SegmentedChoice from './SegmentedChoice'
import { t } from '../shared/i18n'

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: t('System') },
  { value: 'light', label: t('Light') },
  { value: 'dark', label: t('Dark') },
]

const SIZES: { value: ThumbSize; label: string }[] = [
  { value: 'small', label: t('Small') },
  { value: 'medium', label: t('Medium') },
  { value: 'large', label: t('Large') },
]

const GROUNDS: { value: PhotoGround; label: string }[] = [
  { value: 'auto', label: t('Automatic', undefined, 'short') },
  { value: 'light', label: t('Light gray') },
  { value: 'medium', label: t('Gray') },
  { value: 'dark', label: t('Dark gray') },
]

/** Theme and thumbnails of the application on this device. */
export default function AppearanceSettings() {
  const { preference, setPreference } = useTheme()
  const { compact } = useCompactLayout()
  const thumbSize = useThumbSize()
  const ground = usePhotoGround()
  return (
    <Section title={t('Appearance')} hint={t('Light or dark. “System” follows this device.')}>
      <SegmentedChoice
        label={t('Appearance')}
        name="appearance"
        options={OPTIONS}
        value={preference}
        onChange={setPreference}
      />
      <Section
        title={t('Around an open photo')}
        hint={t('A neutral gray, so that you see the colors of the photo as they are.')}
      >
        <SegmentedChoice
          label={t('Around an open photo')}
          name="photo-ground"
          options={GROUNDS}
          value={ground}
          onChange={setPhotoGround}
        />
      </Section>
      {compact ? (
        <Section
          title={t('Thumbnails')}
          hint={t('You can also pinch with two fingers on the photos.')}
        >
          <SegmentedChoice
            label={t('Thumbnails')}
            name="thumbnails"
            options={SIZES}
            value={namedThumbSize(thumbSize)}
            onChange={(size) => setThumbSize(THUMB_SIZES[size])}
          />
        </Section>
      ) : null}
    </Section>
  )
}
