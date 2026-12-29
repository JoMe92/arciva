import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckIcon, CloseIcon } from '../features/workspace/components/icons'
import { AreaIcon, ArrowIcon, DrawIcon, PointIcon } from '../shared/icons/FeedbackIcons'
import { formatDateTime } from '../shared/format'
import { createShared, useShared, type Shared } from '../shared/hooks/useShared'
import { t } from '../shared/i18n'
import type { Comment, Shape, ShapeKind } from './api'

const TOOLS = [
  { kind: 'point', name: t('Point'), Icon: PointIcon },
  { kind: 'area', name: t('Area'), Icon: AreaIcon },
  { kind: 'arrow', name: t('Arrow'), Icon: ArrowIcon },
  { kind: 'line', name: t('Draw'), Icon: DrawIcon },
] as const

/** What was written, oldest first. `labels` are the numbers of the marked places. */
export function Comments({
  comments,
  labels,
  active,
  onActivate,
  onTakeBack,
  actions,
}: {
  comments: Comment[]
  labels?: Map<number, string>
  active?: number | null
  onActivate?: (id: number) => void
  onTakeBack?: (comment: Comment) => Promise<void>
  /** What the photographer can do with a comment. */
  actions?: (comment: Comment) => ReactNode
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const activeRef = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (active != null) activeRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [active])
  return (
    <>
      <ul className="space-y-3">
        {comments.map((comment) => {
          const label = labels?.get(comment.id)
          return (
            <li
              key={comment.id}
              ref={active === comment.id ? activeRef : undefined}
              className={`rounded-card border p-3 ${
                active === comment.id ? 'border-primary' : 'border-border'
              } ${comment.by_owner ? 'bg-surface-muted' : 'bg-surface'}`}
            >
              <div className="flex items-start gap-2">
                {label ? (
                  <button
                    type="button"
                    onClick={() => onActivate?.(comment.id)}
                    aria-label={t('Show place {value}', { value: label })}
                    className="-m-2 flex h-control w-control flex-shrink-0 items-center justify-center"
                  >
                    <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1 text-caption2 tabular-nums text-primary-contrast">
                      {label}
                    </span>
                  </button>
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-footnote font-semibold">
                    {comment.mine
                      ? t('You')
                      : comment.name || (comment.by_owner ? t('Photographer') : t('A visitor'))}
                  </p>
                  <p className="text-caption text-text-muted">
                    {formatDateTime(comment.created_at)}
                  </p>
                </div>
                {comment.done ? (
                  <span className="badge">
                    <CheckIcon className="h-3 w-3" aria-hidden="true" />{' '}
                    {t('Done', undefined, 'comment')}
                  </span>
                ) : null}
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-body">{comment.text}</p>
              {actions?.(comment)}
              {onTakeBack && comment.mine && !comment.done ? (
                <button
                  type="button"
                  onClick={() =>
                    onTakeBack(comment).then(
                      () => setFailed(null),
                      (reason: Error) => setFailed(reason.message)
                    )
                  }
                  className="btn btn--plain btn--compact -mb-1 -ml-3"
                >
                  {t('Take back')}
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
      {failed ? (
        <p role="alert" className="field-error">
          {failed}
        </p>
      ) : null}
    </>
  )
}

type Draft = {
  text: string
  shape: Shape | null
  pending: boolean
  error?: string
  arrived?: boolean
}

const empty: Draft = { text: '', shape: null, pending: false }
export type PhotoDrafts = Shared<Record<number, Draft>>

/** Lives with the open gallery, without redrawing the grid on each keystroke. */
export function usePhotoDrafts() {
  const [drafts] = useState(() => createShared<Record<number, Draft>>({}))
  return drafts
}

export function usePhotoDraft(drafts: PhotoDrafts, number: number) {
  const draft = useShared(drafts, (all) => all[number] ?? empty)
  const update = (change: (current: Draft) => Draft) => {
    const all = drafts.get()
    drafts.set({ ...all, [number]: change(all[number] ?? empty) })
  }
  return { draft, update }
}

/** Write a comment, and mark the place it is about. */
export function Composer({
  label,
  tool,
  photoDraft,
  onTool,
  onSend,
  filled = true,
}: {
  label: string
  tool?: ShapeKind | null
  photoDraft?: ReturnType<typeof usePhotoDraft>
  /** Missing where nothing can be marked. */
  onTool?: (tool: ShapeKind | null) => void
  onSend: (text: string, shape: Shape | null) => Promise<boolean>
  /** Not where the view has another main button. */
  filled?: boolean
}) {
  const [local, setLocal] = useState(empty)
  const { draft, update } = photoDraft ?? { draft: local, update: setLocal }
  const { text, shape, pending, error, arrived } = draft
  const field = useRef<HTMLTextAreaElement>(null)
  const previousShape = useRef(shape)
  useEffect(() => {
    // Returning to a marked photo must leave the arrow keys with the viewer.
    if (shape && shape !== previousShape.current) field.current?.focus()
    previousShape.current = shape
  }, [shape])
  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!text.trim() || pending) return
    const sending = { text, shape, pending: true }
    update(() => sending)
    try {
      const sent = await onSend(text.trim(), shape)
      // The visitor may already be writing or marking the next comment.
      update((now) =>
        sent && now === sending ? { ...empty, arrived: true } : { ...now, pending: false }
      )
    } catch (reason) {
      update((now) => ({ ...now, pending: false, error: (reason as Error).message }))
    }
  }
  return (
    <form onSubmit={send} className="space-y-2">
      {onTool ? (
        <div className="flex items-center gap-1" role="group" aria-label={t('Mark a place')}>
          {shape ? (
            <span className="chip flex-1 justify-between">
              {t('Place marked')}
              <button
                type="button"
                onClick={() => update((now) => ({ ...now, shape: null }))}
                aria-label={t('Remove the mark')}
                className="-mr-2 flex h-control-compact w-control-compact items-center justify-center"
              >
                <CloseIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </span>
          ) : (
            TOOLS.map(({ kind, name, Icon }) => (
              <button
                key={kind}
                type="button"
                aria-pressed={tool === kind}
                onClick={() => onTool(tool === kind ? null : kind)}
                className={`flex min-h-control flex-1 flex-col items-center justify-center gap-0.5 rounded-item text-caption focus-visible:outline-2 focus-visible:outline-focus ${
                  tool === kind
                    ? 'bg-primary text-primary-contrast'
                    : 'text-text-muted hover:bg-surface-hover'
                }`}
              >
                <Icon className="h-5 w-5" />
                {name}
              </button>
            ))
          )}
        </div>
      ) : null}
      <textarea
        ref={field}
        rows={2}
        maxLength={2000}
        aria-label={label}
        placeholder={label}
        value={text}
        onChange={(event) => {
          const value = event.target.value
          update((now) => ({ ...now, text: value, arrived: false }))
        }}
        className="field w-full"
      />
      {error ? (
        <p role="alert" className="field-error">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={!text.trim() || pending}
        className={`btn ${filled ? 'btn--primary' : 'btn--secondary'} w-full`}
      >
        {pending ? t('Sending…') : t('Send comment')}
      </button>
      <p role="status" className="field-hint empty:hidden">
        {arrived && !text ? t('The comment has arrived.') : null}
      </p>
    </form>
  )
}
