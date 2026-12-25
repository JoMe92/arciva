import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../features/auth/AuthContext'
import { chooseDatabasePlace, fetchDatabasePlace } from '../shared/api/databasePlace'
import { fromServer, t } from '../shared/i18n'

const KEY = ['database-place']

/** Brings the database of the desktop application to a faster disk. */
export default function DatabaseSettings() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [folder, setFolder] = useState('')
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: fetchDatabasePlace,
    enabled: Boolean(user?.is_owner),
  })
  const choose = useMutation({
    mutationFn: chooseDatabasePlace,
    onSuccess: (state) => {
      queryClient.setQueryData(KEY, state)
      setFolder('')
    },
  })
  if (!data?.available || !user?.is_owner) return null
  const submit = (event: FormEvent) => {
    event.preventDefault()
    choose.mutate(folder.trim())
  }
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">{t('Place of the database')}</h3>
      <p className="field-hint">
        {t(
          'If your photos are on a hard disk, large projects open faster with the database on an SSD. The photos stay where they are.'
        )}
      </p>
      <p className="select-all break-all font-mono text-body">{data.folder}</p>
      {data.next_folder ? (
        <div role="status" className="message space-y-2">
          <p>{t('Close Arciva and start it again. It then moves the database to this folder:')}</p>
          <p className="break-all font-mono">{data.next_folder}</p>
          <button
            type="button"
            className="btn btn--secondary"
            disabled={choose.isPending}
            onClick={() => choose.mutate(null)}
          >
            {t('Do not move it')}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          {data.problem ? (
            <p role="status" className="message message--warning">
              {t('The database was not moved: {problem}', { problem: fromServer(data.problem) })}
            </p>
          ) : null}
          <label className="field-label">
            {t('New folder on a disk of this computer')}
            <input
              required
              className="field"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={1000}
              value={folder}
              onChange={(event) => setFolder(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className="btn btn--secondary"
            disabled={choose.isPending || !folder.trim()}
          >
            {t('Move at the next start')}
          </button>
        </form>
      )}
      {choose.error ? (
        <p role="alert" className="field-error">
          {choose.error.message}
        </p>
      ) : null}
    </section>
  )
}
