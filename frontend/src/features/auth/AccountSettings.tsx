import { useState } from 'react'
import { changePassword, fetchEvents } from '../../shared/api/auth'
import AccountForm, { Field, MIN_PASSWORD_LENGTH } from './AccountForm'
import { useAuth } from './AuthContext'
import Devices from './Devices'
import SecondFactor from './SecondFactor'
import SecurityEvents from './SecurityEvents'
import Section from '../../components/Section'
import { t } from '../../shared/i18n'

/** The account that is logged in, and what can be done with it. */
export default function AccountSettings({ keepOpen }: { keepOpen?: (hold: boolean) => void }) {
  const { user } = useAuth()
  const [changing, setChanging] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  return (
    <Section
      title={t('Account')}
      hint={
        <span className="break-words">
          {t('You are logged in as {email}.', { email: user?.email ?? '' })}
        </span>
      }
    >
      <div className="space-y-3">
        {changing ? (
          <AccountForm
            action={t('Change password')}
            onCancel={() => setChanging(false)}
            onSubmit={async (data) => {
              await changePassword({
                current_password: String(data.get('current')),
                new_password: String(data.get('new')),
              })
              setChanging(false)
              setDone(t('The password is changed. All other devices are logged out.'))
            }}
          >
            {/* Tells password managers which account this is. */}
            <input type="hidden" autoComplete="username" value={user?.email ?? ''} readOnly />
            <Field
              label={t('Current password')}
              name="current"
              type="password"
              autoComplete="current-password"
              enterKeyHint="next"
              autoFocus
            />
            <Field
              label={t('New password (at least {MIN_PASSWORD_LENGTH} characters)', {
                MIN_PASSWORD_LENGTH,
              })}
              name="new"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
            />
          </AccountForm>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDone(null)
              setChanging(true)
            }}
            className="btn btn--secondary"
          >
            {t('Change password…')}
          </button>
        )}
        {done ? (
          <p role="status" className="message message--success">
            {done}
          </p>
        ) : null}
      </div>
      <SecondFactor keepOpen={keepOpen} />
      <Devices />
      <SecurityEvents load={() => fetchEvents()} title={t('Recent activity')} />
    </Section>
  )
}
