import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  allowPhonePhotos,
  phoneConsentOf,
  type AiState,
  type PhoneConsent as Consent,
} from '../../shared/api/ai'
import { fetchKindsState } from '../../shared/api/photoKind'
import { useServerCan } from '../../shared/hooks/useServerCan'
import { t } from '../../shared/i18n'
import ConsentChoice from './ConsentChoice'
import { useTakeAiState } from './useAi'
import { useAuth } from '../auth/AuthContext'

const WIDTH: Record<Consent, number> = { no: 0, photos: 1, yes: 2 }

/** In the settings: what the AI may see of a phone. Nothing is sent before it is saved. */
export default function PhoneConsent({ state }: { state: AiState }) {
  const can = useServerCan('phone-ai')
  const { user } = useAuth()
  const { onMutate, onSuccess } = useTakeAiState()
  const saved = phoneConsentOf(state)
  // Only with a button: the arrow keys go through all answers.
  const [chosen, setChosen] = useState<Consent | null>(null)
  const value = chosen ?? saved
  const save = useMutation({
    mutationFn: ({ next }: { next: Consent; wider: boolean }) => allowPhonePhotos(next, user?.id),
    onMutate,
    onSuccess: (answer, change, before) => {
      onSuccess(answer, change, before)
      setChosen(null)
    },
  })
  const { data: kinds } = useQuery({
    queryKey: ['photo-kinds'],
    queryFn: fetchKindsState,
    enabled: can === true && value === 'photos',
  })
  if (!can) return null
  const before = state.new + state.failed > 0
  return (
    <div className="space-y-2">
      <ConsentChoice
        company={state.company}
        value={value}
        onChange={setChosen}
        disabled={save.isPending}
      />
      {value === 'photos' && kinds?.finds_documents === false ? (
        <p className="message">
          {t(
            'Arciva cannot recognize documents yet. Photos wait until you turn on “Find animals and things”, or choose “Yes, all”.'
          )}
        </p>
      ) : null}
      {value !== saved ? (
        <button
          type="button"
          className="btn btn--primary"
          disabled={save.isPending}
          onClick={() => save.mutate({ next: value, wider: WIDTH[value] > WIDTH[saved] })}
        >
          {save.isPending ? t('Saving…') : t('Save')}
        </button>
      ) : save.isSuccess ? (
        <p role="status" className="message">
          {!save.variables.wider
            ? t('Saved')
            : before
              ? t(
                  'New photos of the phone are analyzed from now on. Those from before are only sent if you choose “Analyze … from before”.'
                )
              : t('New photos of the phone are analyzed from now on.')}
        </p>
      ) : null}
      {save.error ? (
        <p role="alert" className="field-error">
          {save.error.message}
        </p>
      ) : null}
    </div>
  )
}
