import type { ReactNode } from 'react'
import CommandToCopy from '../../components/CommandToCopy'
import Disclosure from '../../components/Disclosure'
import Field from '../../components/Field'
import { rich, t } from '../../shared/i18n'

const link = (href: string) => (
  <a href={href} target="_blank" rel="noreferrer" className="underline" />
)

/** How to get a token of Fly.io, and the field for it. */
export function FlyToken({
  disabled,
  command,
  first,
  where,
  value,
  onChange,
}: {
  disabled?: boolean
  command: string
  /** A step before the token. */
  first?: ReactNode
  /** Where the website of Fly.io makes the same token. */
  where: string
  value: string
  onChange: (token: string) => void
}) {
  return (
    <>
      <ol className="list-decimal space-y-3 pl-5 text-body">
        {first ? <li>{first}</li> : null}
        <li className="space-y-2">
          <p>
            {rich(
              'Create a token that works for one hour. Run this in a terminal in which <0>flyctl</0> is logged in:',
              [link('https://fly.io/docs/flyctl/install/')]
            )}
          </p>
          <CommandToCopy command={command} />
          <p className="field-hint">
            {t('Without a terminal:')} {where}
          </p>
        </li>
        <li>
          {rich(
            'Paste all of the token below. The word <0>FlyV1</0> at the beginning belongs to it.',
            [<code />]
          )}
        </li>
      </ol>
      <Disclosure title={t('Does Fly.io demand single sign-on?')}>
        <p>
          {t(
            'Fly.io gives you no personal token as soon as one organisation of your account demands single sign-on. That is not your mistake.'
          )}
        </p>
        <p>
          {t(
            'You do not need a personal token. The one described here is only for your own organisation or gallery host.'
          )}
        </p>
        <p>
          {t(
            'If Fly.io refuses this one as well, check with which account you are logged in. You can also create an account of its own for the galleries, outside of that organisation.'
          )}
        </p>
      </Disclosure>
      <Field
        label={t('Token of Fly.io')}
        hint={t(
          'Arciva uses it only this once, and does not keep it. You can delete it at Fly.io afterwards.'
        )}
      >
        {(field) => (
          <input
            type="password"
            disabled={disabled}
            required
            autoComplete="off"
            minLength={20}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            {...field}
          />
        )}
      </Field>
    </>
  )
}
