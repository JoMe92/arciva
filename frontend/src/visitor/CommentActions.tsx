import { useState, type ReactNode } from 'react'
import DeleteQuestion from '../components/DeleteQuestion'
import { t } from '../shared/i18n'
import type { Comment } from './api'

/** The question stays with the comment, also inside the photo dialog. */
export function CommentActions({
  comment,
  label,
  busy = false,
  onDelete,
  children,
}: {
  comment: Pick<Comment, 'by_owner' | 'shape'>
  label: string
  busy?: boolean
  onDelete?: () => Promise<void>
  children?: ReactNode
}) {
  const [step, setStep] = useState<'ready' | 'asking' | 'deleting' | 'kept'>('ready')
  const [error, setError] = useState<string | null>(null)

  if (onDelete && (step === 'asking' || step === 'deleting')) {
    const pending = step === 'deleting'
    const confirm = comment.by_owner ? t('Delete reply') : t('Delete comment')
    const remove = async () => {
      setStep('deleting')
      setError(null)
      try {
        await onDelete()
      } catch (reason) {
        setError((reason as Error).message)
      } finally {
        setStep('asking')
      }
    }
    return (
      <>
        <DeleteQuestion
          className="mt-2"
          deleteLabel={pending ? t('Deleting…') : confirm}
          busy={busy || pending}
          onDelete={remove}
          onKeep={() => {
            setStep('kept')
            setError(null)
          }}
        >
          {comment.by_owner
            ? t('This reply will be deleted for good.')
            : comment.shape
              ? t('This comment and its mark will be deleted for good.')
              : t('This comment will be deleted for good.')}
        </DeleteQuestion>
        {error ? (
          <p role="alert" className="field-error">
            {error}
          </p>
        ) : null}
      </>
    )
  }
  return (
    <div className="-mb-1 -ml-3 flex flex-wrap">
      {children}
      {onDelete ? (
        <button
          type="button"
          disabled={busy}
          autoFocus={step === 'kept'}
          onClick={() => setStep('asking')}
          className="btn btn--danger-plain btn--compact"
        >
          {label}
        </button>
      ) : null}
    </div>
  )
}
