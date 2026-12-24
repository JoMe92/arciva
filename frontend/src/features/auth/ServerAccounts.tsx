import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ACCOUNTS_KEY,
  addAccount,
  deleteAccount,
  fetchAccounts,
  fetchEvents,
  lockAccount,
  resetPassword,
  type Account,
} from '../../shared/api/auth'
import { formatBytes } from '../../shared/formatBytes'
import AccountForm, { Field, MIN_PASSWORD_LENGTH, OwnPassword } from './AccountForm'
import { useAuth } from './AuthContext'
import { formatTime } from './formatTime'
import SecurityEvents from './SecurityEvents'

type Change = { kind: 'add' } | { kind: 'password' | 'lock' | 'delete'; account: Account }

const NewPassword = ({ label }: { label: string }) => (
  <Field
    label={`${label} (at least ${MIN_PASSWORD_LENGTH} characters)`}
    name="password"
    type="password"
    autoComplete="new-password"
    minLength={MIN_PASSWORD_LENGTH}
  />
)

/** All accounts of the server, for its owner. */
export default function ServerAccounts() {
  const { user } = useAuth()
  return user?.is_owner ? <Accounts /> : null
}

function Accounts() {
  const queryClient = useQueryClient()
  const { data, error } = useQuery({ queryKey: ACCOUNTS_KEY, queryFn: fetchAccounts })
  const [change, setChange] = useState<Change | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const start = (next: Change) => {
    setDone(null)
    setChange(next)
  }
  const cancel = () => setChange(null)
  const finish = (message: string) => {
    setChange(null)
    setDone(message)
    void queryClient.invalidateQueries({ queryKey: ACCOUNTS_KEY })
  }

  const form = (change: Exclude<Change, { kind: 'add' }>) => {
    const { account } = change
    if (change.kind === 'password')
      return (
        <AccountForm
          action="Set password"
          onCancel={cancel}
          onSubmit={async (data) => {
            await resetPassword(account.id, {
              own_password: String(data.get('own')),
              new_password: String(data.get('password')),
              remove_second_factor: data.has('factor'),
            })
            finish(`${account.email} has a new password and is logged out everywhere.`)
          }}
        >
          <NewPassword label="New password" />
          {account.second_factor ? (
            <label className="flex min-h-control items-center gap-2.5 text-body">
              <input type="checkbox" name="factor" className="accent-primary" />
              Turn off the second factor, because the phone is lost
            </label>
          ) : null}
          <OwnPassword />
        </AccountForm>
      )
    if (change.kind === 'lock')
      return (
        <AccountForm
          action={account.locked ? 'Unlock account' : 'Lock account'}
          onCancel={cancel}
          onSubmit={async (data) => {
            const locked = !account.locked
            await lockAccount(account.id, { own_password: String(data.get('own')), locked })
            finish(
              locked
                ? `${account.email} is logged out and cannot log in.`
                : `${account.email} can log in again.`
            )
          }}
        >
          <p className="text-body">
            {account.locked
              ? 'The account works again, with all of its photos.'
              : 'The account is logged out everywhere. Its photos and shared galleries stay.'}
          </p>
          <OwnPassword autoFocus />
        </AccountForm>
      )
    return (
      <AccountForm
        action="Delete account"
        danger
        onCancel={cancel}
        onSubmit={async (data) => {
          await deleteAccount(account.id, { own_password: String(data.get('own')) })
          finish(`${account.email} and all of its photos are being deleted.`)
        }}
      >
        <p className="message message--danger">
          This deletes the account with all of its photos, {formatBytes(account.used_bytes)}. It
          cannot be undone.
        </p>
        <OwnPassword autoFocus />
      </AccountForm>
    )
  }

  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">Accounts of this server</h3>
      <p className="field-hint">
        Only you can see this, because you set up the server. Every account has a library of its
        own, which nobody else sees.
      </p>
      {error ? (
        <p role="alert" className="field-error">
          {error.message}
        </p>
      ) : null}
      <ul className="divide-y divide-border rounded-2xl border border-border">
        {data?.map((account) => (
          <li key={account.id} className="space-y-2 px-4 py-3">
            <div>
              <p className="break-words text-body">
                {account.email} {account.is_owner ? <span className="badge">You</span> : null}
                {account.locked ? <span className="badge">Locked</span> : null}
              </p>
              <p className="field-hint">
                {[
                  formatBytes(account.used_bytes),
                  account.second_factor ? 'second factor on' : 'no second factor',
                  account.last_seen_at
                    ? `last used ${formatTime(account.last_seen_at)}`
                    : 'not logged in',
                ].join(' · ')}
              </p>
            </div>
            {account.is_owner ? null : change?.kind !== 'add' &&
              change?.account.id === account.id ? (
              form(change)
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-label={`Set password of ${account.email}`}
                  onClick={() => start({ kind: 'password', account })}
                  className="btn btn--secondary"
                >
                  Set password
                </button>
                <button
                  type="button"
                  aria-label={`${account.locked ? 'Unlock' : 'Lock'} ${account.email}`}
                  onClick={() => start({ kind: 'lock', account })}
                  className="btn btn--secondary"
                >
                  {account.locked ? 'Unlock' : 'Lock'}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${account.email}`}
                  onClick={() => start({ kind: 'delete', account })}
                  className="btn btn--danger-plain"
                >
                  Delete
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {change?.kind === 'add' ? (
        <AccountForm
          action="Add account"
          onCancel={cancel}
          onSubmit={async (data) => {
            const { email } = await addAccount({
              email: String(data.get('email')),
              password: String(data.get('password')),
              own_password: String(data.get('own')),
            })
            finish(`${email} can log in now and has a library of its own.`)
          }}
        >
          <Field label="Email" name="email" type="email" autoComplete="off" autoFocus />
          <NewPassword label="Password" />
          <OwnPassword />
        </AccountForm>
      ) : (
        <button type="button" onClick={() => start({ kind: 'add' })} className="btn btn--secondary">
          Add account
        </button>
      )}
      {done ? (
        <p role="status" className="message message--success">
          {done}
        </p>
      ) : null}
      <SecurityEvents title="Activity of all accounts" everybody load={() => fetchEvents(true)} />
    </section>
  )
}
