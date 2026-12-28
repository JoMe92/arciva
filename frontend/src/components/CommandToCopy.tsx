import { useRef, useState } from 'react'
import { t } from '../shared/i18n'

/** A command for the terminal, and a button that copies it and nothing else. */
export default function CommandToCopy({ command }: { command: string }) {
  const code = useRef<HTMLElement>(null)
  /** Which one, so that the word goes away when the command changes. */
  const [copied, setCopied] = useState('')
  const [selected, setSelected] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(command)
      setSelected(false)
    } catch {
      // Browsers only offer the clipboard on secure pages.
      if (code.current) window.getSelection()?.selectAllChildren(code.current)
      setSelected(true)
    }
  }
  return (
    <div className="space-y-2">
      <code
        ref={code}
        className="block select-all rounded-card border border-border bg-surface-subtle px-3 py-2.5 text-caption [overflow-wrap:anywhere]"
      >
        {command}
      </code>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void copy()} className="btn btn--secondary">
          {copied === command ? t('Copied') : t('Copy command')}
        </button>
        <span role="status" className="field-hint">
          {selected ? t('The command is selected. Copy it from here.') : null}
        </span>
      </div>
    </div>
  )
}
