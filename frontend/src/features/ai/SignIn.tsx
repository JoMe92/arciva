import { useEffect, useState } from 'react'
import { HELP_URL } from '../../shared/help'
import { rich, t } from '../../shared/i18n'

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
        {t('This uses your own subscription for {program}. Arciva itself costs nothing extra.', {
          program,
        })}
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-footnote">
        <li>{t('Copy this command.')}</li>
        <li>
          {rich(
            'On the computer that runs Arciva, open <0>Terminal</0>, or <1>PowerShell</1> on Windows. Paste the command and press Enter.',
            [<strong />, <strong />]
          )}
        </li>
        <li>{t('Open the link it shows, sign in, and come back here.')}</li>
      </ol>
      <code className="block select-all rounded-card border border-border bg-surface-subtle px-3 py-2.5 text-caption [overflow-wrap:anywhere]">
        {command}
      </code>
      <div className="flex flex-wrap items-center gap-3">
        {/* Browsers only offer the clipboard on secure pages. */}
        {navigator.clipboard ? (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() =>
              void navigator.clipboard.writeText(command).then(
                () => setCopied(true),
                () => undefined
              )
            }
          >
            {copied ? t('Copied') : t('Copy command')}
          </button>
        ) : null}
        <span role="status" className="text-footnote text-text-muted">
          {t('Waiting for your sign-in…')}
        </span>
      </div>
      <p className="text-footnote text-text-muted">
        {rich(
          'Is somebody else running this server? Send them the command, and sign in together. Your login stays with {program}. Arciva never sees it. <0>All steps with explanations</0>',
          [
            <a
              href={`${HELP_URL}ai-setup/`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            />,
          ],
          { program }
        )}
      </p>
    </div>
  )
}
