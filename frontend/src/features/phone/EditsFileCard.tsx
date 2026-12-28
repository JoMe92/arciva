import { useRef } from 'react'
import { formatDate } from '../../shared/format'
import { t } from '../../shared/i18n'
import { useEditsState, useReadEdits, useSaveEdits } from './useEditsFile'

/** Without a server, a file is the only copy of the stars and edits outside of this phone. */
export default function EditsFileCard() {
  const { data } = useEditsState()
  const save = useSaveEdits()
  const read = useReadEdits()
  const input = useRef<HTMLInputElement>(null)
  const busy = save.isPending || read.isPending
  const error = save.error ?? read.error
  const done = read.data ?? save.data
  return (
    <section
      aria-labelledby="edits-file"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 text-body"
    >
      <h2 id="edits-file" className="text-subhead">
        {t('Projects, stars and edits as a file')}
      </h2>
      <p>
        {t(
          'If this phone is lost, so are they. Save them as a file now and then, and keep it somewhere else. The photos themselves are not in it.'
        )}
      </p>
      {data ? (
        <p className="text-text-muted">
          {data.saved
            ? t('Last saved on {date}.', { date: formatDate(data.saved) })
            : t('Not saved yet.')}{' '}
          {data.saved && data.hasNew ? t('There are newer changes.') : null}
        </p>
      ) : null}
      <p className="field-hint">
        {t(
          'The file is not encrypted. Whoever has it can read the names of your projects and photos.'
        )}
      </p>
      {error ? (
        <p role="alert" className="message message--danger">
          {error.message}
        </p>
      ) : done ? (
        <p role="status" className="message">
          {done}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn--secondary"
          disabled={busy}
          onClick={() => {
            read.reset()
            save.mutate()
          }}
        >
          {save.isPending ? t('Saving…') : t('Save as a file…')}
        </button>
        <button
          type="button"
          className="btn btn--secondary"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {read.isPending ? t('Reading…') : t('Read a file…')}
        </button>
        <input
          ref={input}
          type="file"
          // Without `accept`: many places say nothing about the kind of such a file.
          hidden
          aria-hidden="true"
          tabIndex={-1}
          onChange={({ target }) => {
            const [file] = target.files ?? []
            // The same one can be chosen again.
            target.value = ''
            if (!file) return
            save.reset()
            read.mutate(file)
          }}
        />
      </div>
    </section>
  )
}
