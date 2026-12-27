import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { allowPhonePhotos, phoneConsentOf, type PhoneConsent } from '../../shared/api/ai'
import { useServerCan } from '../../shared/hooks/useServerCan'
import { t } from '../../shared/i18n'
import { hasPlugin } from '../../shared/native'
import ConsentChoice from '../ai/ConsentChoice'
import { AI_KEY, useAi, useTakeAiState } from '../ai/useAi'
import { useAuth } from '../auth/AuthContext'
import {
  endPhoneAiQuestion,
  owesNo,
  oweNo,
  rememberAsked,
  settleNo,
  useAiQuestionWanted,
  wasAsked,
} from './aiQuestion'
import { useBackup } from './useBackup'

const RESEND_MS = 30_000

function Question({
  account,
  company,
  afterRule,
  onClose,
}: {
  account: string
  company: string
  afterRule: boolean
  onClose: () => void
}) {
  const form = useId()
  const { onMutate, onSuccess } = useTakeAiState()
  const [value, setValue] = useState<PhoneConsent>('no')
  // A “Yes” may have arrived although its answer did not. From then on, only an answer that has
  // arrived ends the question.
  const [tried, setTried] = useState(false)
  const save = useMutation({
    // One after the other, also with those of the settings.
    scope: { id: 'phone-consent' },
    // Says at once that there is no connection, and does not wait for one.
    networkMode: 'always',
    mutationFn: (consent: PhoneConsent) => allowPhonePhotos(consent, account),
    onMutate,
    onSuccess: (state, consent, before) => {
      onSuccess(state, consent, before)
      // A “No” can be on its way behind this “Yes”.
      if (consent !== 'no' && owesNo(account)) return
      settleNo(account)
      onClose()
    },
    // Whoever closes the app now has not allowed anything.
    onError: (_, consent) => {
      if (consent !== 'no') oweNo(account)
    },
  })
  // On a phone on its side, it would be below the edge.
  const problem = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (save.error) problem.current?.scrollIntoView?.({ block: 'nearest' })
  }, [save.error])
  const sayNo = () => {
    setValue('no')
    if (save.isPending && save.variables === 'no') return
    if (tried) oweNo(account)
    save.mutate('no')
    // Nothing was allowed yet, so it is a “No” also if this does not arrive.
    if (!tried) onClose()
  }
  return createPortal(
    <ModalShell
      title={t('AI for photos of the phone')}
      onClose={sayNo}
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
          if (value === 'no') sayNo()
          else if (!save.isPending) {
            setTried(true)
            settleNo(account)
            save.mutate(value)
          }
        }}
      >
        <p className="text-body">
          {afterRule
            ? t('The rule is saved, and the backup works in any case.')
            : t('The backup works in any case.')}
        </p>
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
          <p ref={problem} role="alert" className="field-error">
            {t(
              'Your answer has not arrived, and the AI may be allowed to see the photos. Please try again.'
            )}{' '}
            {save.error.message}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}

/** The app was closed before a “No” had arrived. */
function SendNo({ account }: { account: string }) {
  const queryClient = useQueryClient()
  useEffect(() => {
    const send = () => {
      // The settings can have saved a newer answer meanwhile.
      if (!owesNo(account)) return
      allowPhonePhotos('no', account).then(
        () => {
          settleNo(account)
          rememberAsked(account)
          void queryClient.invalidateQueries({ queryKey: AI_KEY })
        },
        () => {}
      )
    }
    send()
    const again = setInterval(send, RESEND_MS)
    return () => clearInterval(again)
  }, [account, queryClient])
  return null
}

function IfOpen({ account, afterRule }: { account: string; afterRule: boolean }) {
  const { data: ai } = useAi()
  const [owed] = useState(() => owesNo(account))
  // Stays once it is there: the state can say “Yes” while its answer got lost, see above.
  const [company, setCompany] = useState<string | null>(null)
  const open =
    ai?.enabled && phoneConsentOf(ai) === 'no' && !ai.phone_answered && !wasAsked(account)
  const askOnce = Boolean(open) && !afterRule && ai?.phone_answered === false
  const { data: backup } = useBackup(askOnce, false)
  const hasRule = Boolean(backup?.enabled && !backup.offer && backup.rules?.length)
  if (owed) return <SendNo account={account} />
  if (company === null) {
    if (ai && open && (afterRule || (askOnce && hasRule))) setCompany(ai.company)
    return null
  }
  return (
    <Question
      account={account}
      company={company}
      afterRule={afterRule}
      onClose={() => {
        rememberAsked(account)
        setCompany(null)
        endPhoneAiQuestion()
      }}
    />
  )
}

/**
 * Asks once: after the first rule of a backup, or if there is a rule and an AI but no answer, as
 * after an update. Whoever closes it has said no.
 */
export default function PhoneAiQuestion() {
  const { user } = useAuth()
  const wanted = useAiQuestionWanted()
  const can = useServerCan('phone-ai')
  if (!user || !can || !(wanted || hasPlugin('ArcivaBackup') || owesNo(user.id))) return null
  return <IfOpen key={user.id} account={user.id} afterRule={wanted} />
}
