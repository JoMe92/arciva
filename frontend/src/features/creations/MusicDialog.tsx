import { useLargeFiles } from '../../shared/hooks/useLargeFiles'
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import DeleteQuestion from '../../components/DeleteQuestion'
import List, { ListRow } from '../../components/List'
import ModalShell from '../../components/modals/ModalShell'
import Loading from '../../components/Loading'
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
import LoadFailed from '../../components/LoadFailed'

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
  const error = upload.error ?? remove.error
  return createPortal(
    <ModalShell
      title={t('Music')}
      subtitle={t('Use only music that you may use for your film.')}
      onClose={onClose}
      onPrimary={() => choice && onChoose(choice)}
      primaryLabel={t('Use')}
      primaryDisabled={!choice || upload.isPending}
    >
      <div className="relative space-y-4">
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
        {sounds.error ? (
          <LoadFailed onRetry={() => sounds.refetch()}>{sounds.error.message}</LoadFailed>
        ) : null}
        {error ? (
          <p role="alert" className="field-error">
            {error.message}
          </p>
        ) : null}
        {sounds.isPending ? <Loading>{t('Loading the music…')}</Loading> : null}
        {sounds.data ? (
          // Otherwise it is as wide as the longest title.
          <fieldset className="min-w-0">
            <legend className="field-label mb-1.5">{t('Your music')}</legend>
            <List
              empty={t(
                'No music yet. MP3, M4A, AAC, FLAC, OGG, Opus and WAV files up to 100 MB are possible.'
              )}
            >
              {sounds.data.map((sound) => (
                <ListRow
                  key={sound.id}
                  title={sound.title}
                  detail={[sound.artist, timeLabel(sound.seconds)].filter(Boolean).join(' · ')}
                  choice={
                    <input
                      type="radio"
                      name="sound"
                      checked={sound.id === chosen}
                      onChange={() => setChosen(sound.id)}
                      className="accent-primary"
                    />
                  }
                  actions={[
                    {
                      key: 'delete',
                      label: t('Delete'),
                      ariaLabel: t('Delete {title}', { title: sound.title }),
                      danger: true,
                      onSelect: () => setDeleting(sound),
                    },
                  ]}
                />
              ))}
            </List>
          </fieldset>
        ) : null}
        {deleting ? (
          <DeleteQuestion
            deleteLabel={t('Delete the music')}
            busy={remove.isPending}
            onDelete={() => remove.mutate(deleting)}
            onKeep={() => setDeleting(null)}
          >
            {t('Delete “{title}”? Films that use it need other music then.', {
              title: deleting.title,
            })}
          </DeleteQuestion>
        ) : null}
        {choice ? <Listen key={choice.id} sound={choice} /> : null}
      </div>
    </ModalShell>,
    document.body
  )
}

function Listen({ sound: { id, title } }: { sound: Sound }) {
  const src = soundUrl(id)
  const { held, asking, load, holdAgain } = useLargeFiles([src])
  const label = t('Listen to {title}', { title })
  if (held)
    return (
      <button
        type="button"
        disabled={asking}
        onClick={() => void load()}
        className="btn btn--secondary"
      >
        {label}
      </button>
    )
  return (
    <audio
      src={src}
      controls
      preload="none"
      aria-label={label}
      onError={holdAgain}
      className="w-full"
    />
  )
}
