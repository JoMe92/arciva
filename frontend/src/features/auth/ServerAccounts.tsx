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
import { t } from '../../shared/i18n'
import List, { ListRow } from '../../components/List'
import Section from '../../components/Section'
import TrashIcon from '../../shared/icons/TrashIcon'
import LoadFailed from '../../components/LoadFailed'
import Loading from '../../components/Loading'

type Change = { kind: 'add' } | { kind: 'password' | 'lock' | 'delete'; account: Account }

const NewPassword = ({ label }: { label: string }) => (
  <Field
    label={t('{label} (at least {MIN_PASSWORD_LENGTH} characters)', { label, MIN_PASSWORD_LENGTH })}
    name="password"
    type="password"
    autoComplete="new-password"
    enterKeyHint="next"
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
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: ACCOUNTS_KEY,
    queryFn: fetchAccounts,
  })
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
          action={t('Set password')}
          onCancel={cancel}
          onSubmit={async (data) => {
            await resetPassword(account.id, {
              own_password: String(data.get('own')),
              new_password: String(data.get('password')),
              remove_second_factor: data.has('factor'),
            })
            finish(
              t('{email} has a new password and is logged out everywhere.', {
                email: account.email,
              })
            )
          }}
        >
          <NewPassword label={t('New password')} />
          {account.second_factor ? (
            <label className="flex min-h-control items-center gap-2.5 text-body">
              <input type="checkbox" name="factor" className="accent-primary" />
              {t('Turn off the second factor, because the phone is lost')}
            </label>
          ) : null}
          <OwnPassword />
        </AccountForm>
      )
    if (change.kind === 'lock')
      return (
        <AccountForm
          action={account.locked ? t('Unlock account') : t('Lock account')}
          onCancel={cancel}
          onSubmit={async (data) => {
            const locked = !account.locked
            await lockAccount(account.id, { own_password: String(data.get('own')), locked })
            finish(
              locked
                ? t('{email} is logged out and cannot log in.', { email: account.email })
                : t('{email} can log in again.', { email: account.email })
            )
          }}
        >
          <p className="text-body">
            {account.locked
              ? t('The account works again, with all of its photos.')
              : t('The account is logged out everywhere. Its photos and shared galleries stay.')}
          </p>
          <OwnPassword autoFocus />
        </AccountForm>
      )
    return (
      <AccountForm
        action={t('Delete account')}
        danger
        onCancel={cancel}
        onSubmit={async (data) => {
          await deleteAccount(account.id, { own_password: String(data.get('own')) })
          finish(t('{email} and all of its photos are being deleted.', { email: account.email }))
        }}
      >
        <p className="message message--warning">
          {t('This deletes the account with all of its photos, {value}. It cannot be undone.', {
            value: formatBytes(account.used_bytes),
          })}
        </p>
        <OwnPassword autoFocus />
      </AccountForm>
    )
  }

  return (
    <Section
      title={t('Accounts of this server')}
      hint={t(
        'Only you can see this, because you set up the server. Every account has a library of its own, which nobody else sees.'
      )}
    >
      {isPending ? (
        <Loading>{t('Loading the accounts…')}</Loading>
      ) : error ? (
        <LoadFailed onRetry={refetch} busy={isFetching}>
          {t('Could not load the accounts. {message}', { message: error.message })}
        </LoadFailed>
      ) : null}
      <List label={t('Accounts of this server')}>
        {data?.map((account) => {
          const changed = change?.kind !== 'add' && change?.account.id === account.id
          return (
            <ListRow
              key={account.id}
              title={account.email}
              badges={
                <>
                  {account.is_owner ? <span className="badge">{t('You')}</span> : null}
                  {account.locked ? <span className="badge">{t('Locked')}</span> : null}
                </>
              }
              detail={[
                formatBytes(account.used_bytes),
                account.second_factor ? t('second factor on') : t('no second factor'),
                account.last_seen_at
                  ? t('last used {value}', { value: formatTime(account.last_seen_at) })
                  : t('not logged in'),
              ].join(' · ')}
              // Each of them asks for the own password first, hence the dots.
              actions={
                account.is_owner || changed
                  ? []
                  : [
                      {
                        key: 'password',
                        label: t('Set password…'),
                        onSelect: () => start({ kind: 'password', account }),
                      },
                      {
                        key: 'lock',
                        label: account.locked ? t('Unlock account…') : t('Lock account…'),
                        onSelect: () => start({ kind: 'lock', account }),
                      },
                      {
                        key: 'delete',
                        label: t('Delete account…'),
                        icon: <TrashIcon />,
                        danger: true,
                        onSelect: () => start({ kind: 'delete', account }),
                      },
                    ]
              }
            >
              {changed ? form(change) : null}
            </ListRow>
          )
        })}
      </List>
      {change?.kind === 'add' ? (
        <AccountForm
          action={t('Add account')}
          onCancel={cancel}
          onSubmit={async (data) => {
            const { email } = await addAccount({
              email: String(data.get('email')),
              password: String(data.get('password')),
              own_password: String(data.get('own')),
            })
            finish(t('{email} can log in now and has a library of its own.', { email }))
          }}
        >
          <Field
            label={t('Email')}
            name="email"
            type="email"
            autoComplete="off"
            enterKeyHint="next"
            autoFocus
          />
          <NewPassword label={t('Password')} />
          <OwnPassword />
        </AccountForm>
      ) : (
        <button type="button" onClick={() => start({ kind: 'add' })} className="btn btn--secondary">
          {t('Add account…')}
        </button>
      )}
      {done ? (
        <p role="status" className="message message--success">
          {done}
        </p>
      ) : null}
      <SecurityEvents
        title={t('Activity of all accounts')}
        everybody
        load={() => fetchEvents(true)}
      />
    </Section>
  )
}
