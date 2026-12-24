import { useState } from 'react'
import { changePassword, fetchEvents } from '../../shared/api/auth'
import AccountForm, { Field, MIN_PASSWORD_LENGTH } from './AccountForm'
import { useAuth } from './AuthContext'
import Devices from './Devices'
import SecondFactor from './SecondFactor'
import SecurityEvents from './SecurityEvents'

/** The account that is logged in, and what can be done with it. */
export default function AccountSettings() {
  const { user } = useAuth()
  const [changing, setChanging] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  return (
    <section className="space-y-5">
      <div className="space-y-3">
        <h3 className="text-[15px] font-semibold">Account</h3>
        <p className="field-hint break-words">{user?.email}</p>
        {changing ? (
          <AccountForm
            action="Change password"
            onCancel={() => setChanging(false)}
            onSubmit={async (data) => {
              await changePassword({
                current_password: String(data.get('current')),
                new_password: String(data.get('new')),
              })
              setChanging(false)
              setDone('The password is changed. All other devices are logged out.')
            }}
          >
            {/* Tells password managers which account this is. */}
            <input type="hidden" autoComplete="username" value={user?.email ?? ''} readOnly />
            <Field
              label="Current password"
              name="current"
              type="password"
              autoComplete="current-password"
              autoFocus
            />
            <Field
              label={`New password (at least ${MIN_PASSWORD_LENGTH} characters)`}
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
            Change password
          </button>
        )}
        {done ? (
          <p role="status" className="message message--success">
            {done}
          </p>
        ) : null}
      </div>
      <SecondFactor />
      <Devices />
      <SecurityEvents load={() => fetchEvents()} title="Recent activity" />
    </section>
  )
}
