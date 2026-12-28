import { useRef } from 'react'
import CopyButton from '../../components/CopyButton'
import { t } from '../../shared/i18n'
import { withNames } from './controlNames'

type Part = { command: boolean; text: string }

/** Commands stand between lines of ```. The last one may still be on its way. */
const COMMAND = /^[ \t]*```[^\n]*\n([\s\S]*?)(?:^[ \t]*```[ \t]*$|(?![\s\S]))/gm

export function partsOf(text: string): Part[] {
  const parts: Part[] = []
  let end = 0
  for (const found of text.matchAll(COMMAND)) {
    parts.push({ command: false, text: text.slice(end, found.index) })
    parts.push({ command: true, text: found[1] })
    end = found.index + found[0].length
  }
  parts.push({ command: false, text: text.slice(end) })
  return parts.map((part) => ({ ...part, text: part.text.trim() })).filter((part) => part.text)
}

/**
 * What the assistant says. Only text and commands: a picture or link in it could carry something
 * out of the library.
 */
export default function AnswerText({
  text,
  explains,
  working,
  newest,
}: {
  text: string
  /** Names in quotes are those of controls. */
  explains: boolean
  working: boolean
  newest: boolean
}) {
  const shown = useRef<HTMLDivElement>(null)
  const parts = partsOf(text).map((part) =>
    explains && !part.command ? { ...part, text: withNames(part.text) } : part
  )
  return (
    <div className="space-y-1">
      <div
        ref={shown}
        aria-live={newest ? 'polite' : undefined}
        aria-busy={working}
        className="space-y-3"
      >
        {parts.map((part, index) =>
          part.command ? (
            <Command key={index} text={part.text} />
          ) : (
            <p
              key={index}
              className="whitespace-pre-wrap text-[14px] leading-relaxed [overflow-wrap:anywhere]"
            >
              {part.text}
            </p>
          )
        )}
      </div>
      {working ? null : (
        <CopyButton
          text={parts.map((part) => part.text).join('\n\n')}
          shown={shown}
          label={t('Copy')}
          plain
        />
      )}
    </div>
  )
}

function Command({ text }: { text: string }) {
  const shown = useRef<HTMLElement>(null)
  return (
    <div className="space-y-2">
      <pre className="command">
        <code ref={shown}>{text}</code>
      </pre>
      <CopyButton text={text} shown={shown} label={t('Copy command')} />
    </div>
  )
}
