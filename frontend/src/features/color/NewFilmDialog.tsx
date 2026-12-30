import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Field from '../../components/Field'
import ModalShell from '../../components/modals/ModalShell'
import OptionCards from '../../components/OptionCards'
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
        <Field label={t('Name')}>
          {(field) => (
            <input
              {...field}
              value={name}
              maxLength={80}
              autoFocus
              autoComplete="off"
              placeholder={t('Portra 400, my scanner')}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Film')}>
            {(field) => (
              <input
                {...field}
                value={film}
                maxLength={80}
                autoComplete="off"
                onChange={(event) => setFilm(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Light', undefined, 'that shines')}>
            {(field) => (
              <input
                {...field}
                value={light}
                maxLength={80}
                autoComplete="off"
                onChange={(event) => setLight(event.target.value)}
              />
            )}
          </Field>
        </div>
        <OptionCards
          legend={t('Made from')}
          name="film-source"
          options={SOURCES}
          value={source}
          onChange={setSource}
        />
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
