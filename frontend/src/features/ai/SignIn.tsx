import { useEffect, useState } from 'react'
import { HELP_URL } from '../../shared/help'

/** The command with which the user signs in, on the server. */
export default function SignIn({ program, command }: { program: string; command: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])

  return (
    <div className="space-y-3">
      <p className="text-footnote">
        This uses your own subscription for {program}. Arciva itself costs nothing extra.
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-footnote">
        <li>Copy this command.</li>
        <li>
          On the computer that runs Arciva, open <strong>Terminal</strong>, or{' '}
          <strong>PowerShell</strong> on Windows. Paste the command and press Enter.
        </li>
        <li>Open the link it shows, sign in, and come back here.</li>
      </ol>
      <code className="block select-all rounded-card border border-border bg-surface-subtle px-3 py-2.5 text-caption [overflow-wrap:anywhere]">
        {command}
      </code>
      <div className="flex flex-wrap items-center gap-3">
        {/* Browsers only offer the clipboard on secure pages. */}
        {navigator.clipboard ? (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() =>
              void navigator.clipboard.writeText(command).then(
                () => setCopied(true),
                () => undefined
              )
            }
          >
            {copied ? 'Copied' : 'Copy command'}
          </button>
        ) : null}
        <span role="status" className="text-footnote text-text-muted">
          Waiting for your sign-in…
        </span>
      </div>
      <p className="text-footnote text-text-muted">
        Is somebody else running this server? Send them the command, and sign in together. Your
        login stays with {program}. Arciva never sees it.{' '}
        <a
          href={`${HELP_URL}ai-setup/`}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          All steps with explanations
        </a>
      </p>
    </div>
  )
}
