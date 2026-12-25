import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { addColorProfile, type FilmDocument } from '../../shared/api/colorProfiles'
import { PROFILES_KEY } from './colorValues'
import { t } from '../../shared/i18n'

const FORM_ID = 'new-film-form'
const SOURCES: { value: FilmDocument['source']; title: string; text: string }[] = [
  {
    value: 'raw',
    title: t('RAW photo and film'),
    text: t('For your RAW photos, and as a lookup table for all others. The best quality.'),
  },
  {
    value: 'picture',
    title: t('Two finished pictures'),
    text: t('Without RAW photos, for example to match two scans. Becomes a lookup table only.'),
  },
]

/** Starts the profile of a film. The photos come afterwards. */
export function NewFilmDialog({
  onCreated,
  onClose,
}: {
  onCreated: (id: string) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [film, setFilm] = useState('')
  const [light, setLight] = useState(t('Daylight'))
  const [source, setSource] = useState<FilmDocument['source']>('raw')
  const create = useMutation({
    mutationFn: () =>
      addColorProfile({
        kind: 'film',
        name: name.trim(),
        film: {
          film: film.trim(),
          light: light.trim(),
          source,
          charts: [],
          exposure: 0,
          color: true,
        },
      }),
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries({ queryKey: PROFILES_KEY })
      onCreated(id)
    },
  })
  const ready = Boolean(name.trim()) && !create.isPending
  return createPortal(
    <ModalShell
      title={t('New film profile')}
      onClose={onClose}
      closeDisabled={create.isPending}
      formId={FORM_ID}
      primaryLabel={create.isPending ? t('Creating…') : t('Create profile')}
      primaryDisabled={!ready}
    >
      <form
        id={FORM_ID}
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (ready) create.mutate()
        }}
      >
        <label className="field-label">
          {t('Name')}
          <input
            className="field"
            value={name}
            maxLength={80}
            autoFocus
            autoComplete="off"
            placeholder={t('Portra 400, my scanner')}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field-label">
            {t('Film')}
            <input
              className="field"
              value={film}
              maxLength={80}
              autoComplete="off"
              onChange={(event) => setFilm(event.target.value)}
            />
          </label>
          <label className="field-label">
            {t('Light', undefined, 'that shines')}
            <input
              className="field"
              value={light}
              maxLength={80}
              autoComplete="off"
              onChange={(event) => setLight(event.target.value)}
            />
          </label>
        </div>
        <fieldset className="space-y-2">
          <legend className="field-label">{t('Made from')}</legend>
          {SOURCES.map(({ value, title, text }) => (
            <label
              key={value}
              className="flex cursor-pointer gap-3 rounded-card border border-border p-3 has-checked:border-primary has-checked:bg-surface-subtle"
            >
              <input
                type="radio"
                name="film-source"
                value={value}
                checked={source === value}
                onChange={() => setSource(value)}
                className="mt-0.5 h-5 w-5 accent-primary"
              />
              <span className="text-body">
                <span className="block font-semibold">{title}</span>
                <span className="block text-text-muted">{text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {create.isError ? (
          <p role="alert" className="field-error">
            {create.error.message}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
