import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
import UnknownOrigin from './UnknownOrigin'
import { AI_KEY, useTakeAiState } from './useAi'
import { useAuth } from '../auth/AuthContext'
import { settleNo } from '../phone/aiQuestion'

const WIDTH: Record<Consent, number> = { no: 0, photos: 1, yes: 2 }

/**
 * In the settings: what the AI may see of a phone. More is allowed only with a button, because
 * the arrow keys go through all answers. Less counts at once: on a phone the button can be out
 * of sight, and photos would be sent on while “No” is chosen.
 */
export default function PhoneConsent({ state }: { state: AiState }) {
  const can = useServerCan('phone-ai')
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { onMutate, onSuccess } = useTakeAiState()
  const saved = phoneConsentOf(state)
  const [chosen, setChosen] = useState<Consent | null>(null)
  const value = chosen ?? saved
  const save = useMutation({
    // One after the other, so that the last answer is the one that stays.
    scope: { id: 'phone-consent' },
    mutationFn: ({ next }: { next: Consent; wider: boolean }) => allowPhonePhotos(next, user?.id),
    onMutate,
    onSuccess: (answer, change, before) => {
      onSuccess(answer, change, before)
      // This answer is newer than one that did not arrive.
      if (user) settleNo(user.id)
      setChosen((now) => (now === change.next ? null : now))
    },
    onError: (_, change) => {
      // “No” must not be shown while photos are still sent. The answer may only have got lost.
      if (!change.wider) setChosen((now) => (now === change.next ? null : now))
      void queryClient.invalidateQueries({ queryKey: AI_KEY })
    },
  })
  const { data: kinds } = useQuery({
    queryKey: ['photo-kinds'],
    queryFn: fetchKindsState,
    enabled: can === true && value === 'photos',
  })
  const unsaved = value !== saved
  const done = save.isSuccess || (save.isError && saved === save.variables.next)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (unsaved) end.current?.scrollIntoView?.({ block: 'nearest' })
  }, [unsaved, save.error])
  if (!can) return null
  const choose = (next: Consent) => {
    setChosen(next)
    const allowed = save.isPending ? save.variables.next : saved
    if (WIDTH[next] < WIDTH[allowed]) save.mutate({ next, wider: false })
  }
  const before = state.new + state.failed > 0
  return (
    <div className="space-y-2">
      <ConsentChoice company={state.company} value={value} onChange={choose} />
      {value === 'photos' && kinds?.finds_documents === false ? (
        <p className="message">
          {t(
            'Arciva cannot recognize documents yet. Photos wait until you turn on “Find animals and things”, or choose “Yes, all”.'
          )}
        </p>
      ) : null}
      {value !== 'yes' ? <UnknownOrigin /> : null}
      <div ref={end} className="space-y-2">
        {unsaved ? (
          <button
            type="button"
            className="btn btn--primary"
            disabled={save.isPending}
            onClick={() => save.mutate({ next: value, wider: WIDTH[value] > WIDTH[saved] })}
          >
            {save.isPending ? t('Saving…') : t('Save')}
          </button>
        ) : done ? (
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
        {save.error && !done ? (
          <p role="alert" className="field-error">
            {save.variables.wider === false
              ? `${t('Nothing has changed, the AI may see as much as before. Please try again.')} ${save.error.message}`
              : save.error.message}
          </p>
        ) : null}
      </div>
    </div>
  )
}
