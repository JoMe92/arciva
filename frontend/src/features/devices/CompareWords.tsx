import { useMutation, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import {
  confirmStorage,
  HOME_KEY,
  removeStorage,
  type StorageAgent,
} from '../../shared/api/homeStorage'
import { t } from '../../shared/i18n'

/** The last step: nobody may be between the server and the storage. */
export default function CompareWords({
  agent,
  onClose,
}: {
  agent: StorageAgent
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const done = {
    onSuccess: onClose,
    onSettled: () => queryClient.invalidateQueries({ queryKey: HOME_KEY }),
  }
  const confirm = useMutation({ mutationFn: () => confirmStorage(agent.id), ...done })
  const refuse = useMutation({ mutationFn: () => removeStorage(agent.id), ...done })
  const error = confirm.error ?? refuse.error
  const busy = confirm.isPending || refuse.isPending
  return (
    <ModalShell
      title={t('Compare the words of {name}', { name: agent.name })}
      onClose={onClose}
      onPrimary={() => confirm.mutate()}
      primaryLabel={t('They are the same')}
      primaryDisabled={busy}
    >
      <p className="text-body">
        {t('{name} shows six words as well. Are they exactly these, in this order?', {
          name: agent.name,
        })}
      </p>
      <p className="mt-3 select-all rounded-card border border-border bg-surface-subtle p-4 font-mono text-subhead">
        {agent.words}
      </p>
      <p className="field-hint mt-3">
        {t('Other words mean that somebody is between both and could read or change your photos.')}
      </p>
      <button
        type="button"
        className="btn btn--danger-plain mt-3"
        disabled={busy}
        onClick={() => refuse.mutate()}
      >
        {t('They are different: end the connection')}
      </button>
      {error ? (
        <p role="alert" className="field-error mt-2">
          {error.message}
        </p>
      ) : null}
    </ModalShell>
  )
}
