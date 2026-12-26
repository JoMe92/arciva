import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import {
  deleteSound,
  fetchSounds,
  sendSound,
  SOUND_FILES,
  soundUrl,
  type Sound,
} from '../../shared/api/sounds'
import { timeLabel } from './document'
import { formatPercent } from '../../shared/format'
import { t } from '../../shared/i18n'

export const SOUNDS_KEY = ['sounds']

/** Chooses music for a film, from what was uploaded before or from a new file. */
export default function MusicDialog({
  chosenId,
  onChoose,
  onClose,
}: {
  chosenId: string | null
  onChoose: (sound: Sound) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const sounds = useQuery({ queryKey: SOUNDS_KEY, queryFn: fetchSounds })
  const [chosen, setChosen] = useState(chosenId)
  const [sent, setSent] = useState(0)
  const [deleting, setDeleting] = useState<Sound | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: SOUNDS_KEY })
  const upload = useMutation({
    mutationFn: (file: File) => sendSound(file, setSent),
    onMutate: () => setSent(0),
    onSuccess: async ({ id }) => {
      await refresh()
      setChosen(id)
    },
  })
  const remove = useMutation({
    mutationFn: ({ id }: Sound) => deleteSound(id),
    onSuccess: async (_, { id }) => {
      if (chosen === id) setChosen(null)
      setDeleting(null)
      await refresh()
    },
  })
  const choice = sounds.data?.find(({ id }) => id === chosen)
  const error = upload.error ?? remove.error ?? sounds.error
  return createPortal(
    <ModalShell
      title={t('Music')}
      subtitle={t('Use only music that you may use for your film.')}
      onClose={onClose}
      onPrimary={() => choice && onChoose(choice)}
      primaryLabel={t('Use')}
      primaryDisabled={!choice || upload.isPending}
    >
      <div className="space-y-4">
        <input
          ref={fileRef}
          type="file"
          accept={SOUND_FILES}
          aria-label={t('Music file')}
          className="sr-only"
          tabIndex={-1}
          onChange={({ target }) => {
            const file = target.files?.[0]
            target.value = ''
            if (file) upload.mutate(file)
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={upload.isPending}
          className="btn btn--secondary"
        >
          {upload.isPending
            ? t('Uploading, {value}', { value: formatPercent(sent) })
            : t('Upload music')}
        </button>
        {error ? (
          <p role="alert" className="field-error">
            {error.message}
          </p>
        ) : null}
        {sounds.isPending ? <p role="status">{t('Loading the music…')}</p> : null}
        {sounds.data?.length === 0 ? (
          <p className="field-hint">
            {t(
              'No music yet. MP3, M4A, AAC, FLAC, OGG, Opus and WAV files up to 100 MB are possible.'
            )}
          </p>
        ) : null}
        {sounds.data?.length ? (
          // Otherwise it is as wide as the longest title.
          <fieldset className="min-w-0">
            <legend className="field-label mb-1.5">{t('Your music')}</legend>
            <ul className="divide-y divide-border">
              {sounds.data.map((sound) => (
                <li key={sound.id} className="flex items-center gap-2 py-1">
                  <label className="flex min-h-control min-w-0 flex-1 items-center gap-2.5 text-body">
                    <input
                      type="radio"
                      name="sound"
                      checked={sound.id === chosen}
                      onChange={() => setChosen(sound.id)}
                      className="accent-primary"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{sound.title}</span>
                      {sound.artist ? (
                        <span className="field-hint block truncate">{sound.artist}</span>
                      ) : null}
                    </span>
                    <span className="text-footnote tabular-nums">{timeLabel(sound.seconds)}</span>
                  </label>
                  <button
                    type="button"
                    aria-label={t('Delete {title}', { title: sound.title })}
                    onClick={() => setDeleting(sound)}
                    className="btn btn--danger-plain btn--compact"
                  >
                    {t('Delete')}
                  </button>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : null}
        {deleting ? (
          <div
            // Below a long list, nobody would see the question.
            ref={(element) => element?.scrollIntoView?.({ block: 'nearest' })}
            role="alert"
            className="message message--warning space-y-2"
          >
            <p>
              {t('Delete “{title}”? Films that use it need other music then.', {
                title: deleting.title,
              })}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => remove.mutate(deleting)}
                disabled={remove.isPending}
                className="btn btn--danger btn--compact"
              >
                {t('Delete the music')}
              </button>
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="btn btn--plain btn--compact"
              >
                {t('Keep it')}
              </button>
            </div>
          </div>
        ) : null}
        {choice ? (
          <audio
            key={choice.id}
            src={soundUrl(choice.id)}
            controls
            preload="none"
            aria-label={t('Listen to {title}', { title: choice.title })}
            className="w-full"
          />
        ) : null}
      </div>
    </ModalShell>,
    document.body
  )
}
