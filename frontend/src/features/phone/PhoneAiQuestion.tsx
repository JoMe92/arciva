import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { allowPhonePhotos, phoneConsentOf, type PhoneConsent } from '../../shared/api/ai'
import { useServerCan } from '../../shared/hooks/useServerCan'
import { t } from '../../shared/i18n'
import ConsentChoice from '../ai/ConsentChoice'
import { AI_KEY, useAi } from '../ai/useAi'
import { useAuth } from '../auth/AuthContext'
import { endPhoneAiQuestion, rememberAsked, useAiQuestionWanted, wasAsked } from './aiQuestion'

function Question({ company, onClose }: { company: string; onClose: () => void }) {
  const form = useId()
  const queryClient = useQueryClient()
  const [value, setValue] = useState<PhoneConsent>('no')
  const save = useMutation({
    mutationFn: allowPhonePhotos,
    onSuccess: (state) => {
      queryClient.setQueryData(AI_KEY, state)
      onClose()
    },
  })
  return createPortal(
    <ModalShell
      title={t('AI for photos of the phone')}
      onClose={onClose}
      formId={form}
      primaryLabel={save.isPending ? t('Saving…') : t('Done')}
      primaryDisabled={save.isPending}
    >
      <form
        id={form}
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          // Nothing is allowed until somebody says so.
          if (value === 'no') onClose()
          else if (!save.isPending) save.mutate(value)
        }}
      >
        <p className="text-body">{t('The rule is saved, and the backup works in any case.')}</p>
        <ConsentChoice
          company={company}
          value={value}
          onChange={setValue}
          disabled={save.isPending}
        />
        <p className="field-hint">
          {t('You can change this at any time in the settings, under AI.')}
        </p>
        {save.error ? (
          <p role="alert" className="field-error">
            {save.error.message}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}

/** Only if there is an AI, and nobody has allowed anything yet. */
function IfOpen() {
  const { user } = useAuth()
  const can = useServerCan('phone-ai')
  const { data: ai } = useAi()
  if (!user || !can || !ai?.enabled || phoneConsentOf(ai) !== 'no' || wasAsked(user.id)) return null
  return (
    <Question
      company={ai.company}
      onClose={() => {
        rememberAsked(user.id)
        endPhoneAiQuestion()
      }}
    />
  )
}

/** Asks once, after the first rule of a backup. Whoever closes it has said no. */
export default function PhoneAiQuestion() {
  return useAiQuestionWanted() ? <IfOpen /> : null
}
