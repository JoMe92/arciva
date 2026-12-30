import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Field from '../../components/Field'
import ModalShell from '../../components/modals/ModalShell'
import {
  addColorProfile,
  changeColorProfile,
  fetchColorProfiles,
  type Triple,
} from '../../shared/api/colorProfiles'
import type { CalibrationValues } from '../../shared/api/profiles'
import { ChartFinder } from './ChartFinder'
import {
  calibrationForEdits,
  kelvinText,
  lightName,
  neutralForEdits,
  PROFILES_KEY,
  withLight,
} from './colorValues'
import { useColorChart } from './useColorChart'
import { rich, t } from '../../shared/i18n'
import { formatNumber } from '../../shared/format'

const FORM_ID = 'color-chart-form'
const NEW = 'new'

/** The photos that get what was measured. */
export type ChartScope = 'photo' | 'selection' | 'camera'
export type ChartChange = {
  /** Undefined if the photos keep theirs. */
  calibration?: CalibrationValues
  neutral?: Triple
}

/**
 * Calibrates a camera with a photo of a color chart. In a project it also applies what
 * was measured. Without `onApply` it only keeps the calibration for later, as on the
 * page of the color profiles.
 */
export function ChartDialog({
  photo,
  src,
  selectionCount = 1,
  onApply,
  onSaved,
  onBack,
  onClose,
}: {
  photo: { id: string; name: string }
  src: string
  /** RAW photos that are selected together with this one. */
  selectionCount?: number
  /** Rejects with the reason if the photos could not be changed. */
  onApply?: (change: ChartChange, scope: ChartScope, camera: string | null) => Promise<void>
  /** With the name of the calibration that was kept. */
  onSaved?: (name: string) => void
  /** To choose another photo, if this one came from a list. */
  onBack?: () => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const state = useColorChart(photo.id, 'camera')
  const { chart, edition } = state
  const { data: profiles = [] } = useQuery({
    queryKey: PROFILES_KEY,
    queryFn: fetchColorProfiles,
  })
  const own = profiles.filter(
    (profile) => profile.kind === 'calibration' && profile.camera === (chart?.camera ?? null)
  )

  const applies = Boolean(onApply)
  const [calibrates, setCalibrates] = useState(true)
  // A white balance belongs to photos, so there is none to keep without them.
  const [balances, setBalances] = useState(applies)
  const [chosen, setChosen] = useState<string | null>(null)
  const [name, setName] = useState<string | null>(null)
  const [label, setLabel] = useState<string | null>(null)
  const [scope, setScope] = useState<ChartScope>(selectionCount > 1 ? 'selection' : 'photo')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // A second photo of the same camera usually adds another light.
  const target = own.find(({ id }) => id === (chosen ?? own[0]?.id))
  const wantedLabel = label ?? lightName(chart?.kelvin ?? null)
  const wantedName = name ?? chart?.camera ?? t('My camera')
  const usable = Boolean(chart?.raw && chart.reading && !state.busy)
  const ready = usable && (calibrates || balances) && Boolean(target || wantedName.trim())

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!ready || saving || !chart) return
    setSaving(true)
    setError(null)
    try {
      const change: ChartChange = {}
      if (calibrates) {
        const calibration = withLight(target?.calibration, chart, wantedLabel, edition)
        const saved = target
          ? await changeColorProfile(target.id, { calibration })
          : await addColorProfile({
              kind: 'calibration',
              name: wantedName.trim(),
              camera: chart.camera,
              calibration,
            })
        void queryClient.invalidateQueries({ queryKey: PROFILES_KEY })
        // If applying it fails, trying again must not make a second one.
        setChosen(saved.id)
        change.calibration = calibrationForEdits(saved)
        onSaved?.(saved.name)
      }
      if (balances && chart.neutral) change.neutral = neutralForEdits(chart.neutral)
      await onApply?.(change, scope, chart.camera)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('The calibration could not be saved.'))
      setSaving(false)
    }
  }

  const scopes: { value: ChartScope; label: string }[] = [
    { value: 'photo', label: t('Only this photo') },
    ...(selectionCount > 1
      ? [
          {
            value: 'selection' as const,
            label: t('The {selectionCount} selected RAW photos', {
              selectionCount: formatNumber(selectionCount),
            }),
          },
        ]
      : []),
    ...(chart?.camera
      ? [
          {
            value: 'camera' as const,
            label: t('All RAW photos of the {camera} in this project', { camera: chart.camera }),
          },
        ]
      : []),
  ]

  return (
    <ModalShell
      title={applies ? t('Use a color chart') : t('Calibrate a camera')}
      subtitle={photo.name}
      wide
      onClose={onClose}
      closeDisabled={saving}
      formId={FORM_ID}
      primaryLabel={
        !applies
          ? saving
            ? t('Saving…')
            : t('Save')
          : saving
            ? t('Applying…')
            : calibrates
              ? t('Save and apply')
              : t('Apply')
      }
      primaryDisabled={!ready || saving}
      footerLeft={
        onBack ? (
          <button type="button" onClick={onBack} disabled={saving} className="btn btn--plain">
            {t('Another photo')}
          </button>
        ) : undefined
      }
    >
      <ChartFinder src={src} state={state} shows="calibration">
        {chart?.reading && !chart.raw ? (
          <p className="message message--warning">
            {t(
              'Only RAW photos that Arciva can develop calibrate a camera. In this file, the camera has already changed the colors.'
            )}
          </p>
        ) : null}
        {chart?.reading && chart.raw ? (
          <form id={FORM_ID} onSubmit={save} className="space-y-4">
            <fieldset className="space-y-1" hidden={!applies}>
              <legend className="field-label">{t('Take from the chart')}</legend>
              <label className="flex min-h-control items-center gap-3">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-primary"
                  checked={calibrates}
                  onChange={(event) => setCalibrates(event.target.checked)}
                />
                {t('True colors of the camera')}
              </label>
              <label className="flex min-h-control items-center gap-3">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-primary"
                  checked={balances}
                  onChange={(event) => setBalances(event.target.checked)}
                />
                <span>
                  {rich('White balance<0>Suits photos in the same light only.</0>', [
                    <span className="field-hint block" />,
                  ])}
                </span>
              </label>
            </fieldset>
            {calibrates ? (
              <>
                {own.length ? (
                  <Field label={t('Calibration')}>
                    {(field) => (
                      <select
                        {...field}
                        value={target?.id ?? NEW}
                        onChange={(event) => setChosen(event.target.value)}
                      >
                        {own.map((profile) => (
                          <option key={profile.id} value={profile.id}>
                            {t('Add to {name}', { name: profile.name })}
                          </option>
                        ))}
                        <option value={NEW}>{t('New calibration')}</option>
                      </select>
                    )}
                  </Field>
                ) : null}
                {target ? null : (
                  <Field label={t('Name')}>
                    {(field) => (
                      <input
                        {...field}
                        value={wantedName}
                        maxLength={80}
                        autoComplete="off"
                        onChange={(event) => setName(event.target.value)}
                      />
                    )}
                  </Field>
                )}
                <Field label={t('Light', undefined, 'that shines')}>
                  {(field) => (
                    <input
                      {...field}
                      value={wantedLabel}
                      maxLength={60}
                      autoComplete="off"
                      onChange={(event) => setLabel(event.target.value)}
                    />
                  )}
                </Field>
                <p className="field-hint">
                  {chart.kelvin
                    ? target?.calibration?.lights.some(
                        (light) => light.label === wantedLabel.trim()
                      )
                      ? t(
                          'Measured: about {value}. With charts in daylight and lamp light, one calibration suits every light between them. This replaces the light of the same name.',
                          { value: kelvinText(chart.kelvin) }
                        )
                      : t(
                          'Measured: about {value}. With charts in daylight and lamp light, one calibration suits every light between them.',
                          { value: kelvinText(chart.kelvin) }
                        )
                    : target?.calibration?.lights.some(
                          (light) => light.label === wantedLabel.trim()
                        )
                      ? t(
                          'With charts in daylight and lamp light, one calibration suits every light between them. This replaces the light of the same name.'
                        )
                      : t(
                          'With charts in daylight and lamp light, one calibration suits every light between them.'
                        )}
                </p>
              </>
            ) : null}
            {applies ? (
              <Field label={t('Apply to')}>
                {(field) => (
                  <select
                    {...field}
                    value={scope}
                    onChange={(event) => setScope(event.target.value as ChartScope)}
                  >
                    {scopes.map(({ value, label: text }) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : null}
            {error ? (
              <p role="alert" className="field-error">
                {error}
              </p>
            ) : null}
          </form>
        ) : null}
      </ChartFinder>
    </ModalShell>
  )
}
