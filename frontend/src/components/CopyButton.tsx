import { useState, type RefObject } from 'react'
import { t } from '../shared/i18n'

/**
 * Copies a text that is shown beside it. Browsers only offer the clipboard on secure pages:
 * elsewhere the text is selected, so that the user can copy it.
 */
export default function CopyButton({
  text,
  shown,
  label,
  plain = false,
}: {
  text: string
  /** Where the text is, to select it. */
  shown: RefObject<HTMLElement | null>
  /** A verb, and what is copied if there is more than one thing. */
  label: string
  /** Quiet, below a text that is only sometimes copied. */
  plain?: boolean
}) {
  const [message, setMessage] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setMessage(t('Copied.'))
    } catch {
      if (shown.current) window.getSelection()?.selectAllChildren(shown.current)
      setMessage(t('The text is selected. Copy it from here.'))
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2 select-none">
      <button
        type="button"
        onClick={() => void copy()}
        className={`btn ${plain ? 'btn--plain' : 'btn--secondary'} btn--compact`}
      >
        {label}
      </button>
      <span role="status" className="field-hint">
        {message}
      </span>
    </span>
  )
}
