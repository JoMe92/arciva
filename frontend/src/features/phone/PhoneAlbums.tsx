import { useState } from 'react'
import { removeRule, type BackupRule } from '../../shared/backup'
import { t } from '../../shared/i18n'
import PhoneAccess from './PhoneAccess'
import RuleDialog from './RuleDialog'
import { useBackup, useBackupChange } from './useBackup'

/** Without a server: which albums are in the library, and in which projects. */
export default function PhoneAlbums() {
  const { data } = useBackup()
  const change = useBackupChange()
  const [open, setOpen] = useState<BackupRule | 'new' | null>(null)
  if (!data?.rules) return null
  const { rules, albums = [], permitted } = data
  return (
    <section aria-label={t('Albums')} className="max-w-xl space-y-3">
      <h2 className="text-subhead">{t('Albums')}</h2>
      <PhoneAccess />
      {permitted ? (
        <>
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {rules.map((rule) => {
              const names = albums.filter(({ id }) => rule.albums.includes(id))
              const name = names.map((album) => album.name).join(', ') || t('No album')
              return (
                <li key={rule.id} className="flex flex-wrap items-center gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body">{name}</p>
                    {rule.title ? (
                      <p className="truncate text-footnote text-text-muted">{rule.title}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="btn btn--secondary btn--compact"
                    aria-label={t('Change {name}', { name })}
                    onClick={() => setOpen(rule)}
                  >
                    {t('Change')}
                  </button>
                  {rules.length > 1 ? (
                    <button
                      type="button"
                      className="btn btn--plain btn--compact"
                      aria-label={t('Remove {name}', { name })}
                      disabled={change.isPending}
                      onClick={() => change.mutate(() => removeRule(rule.id))}
                    >
                      {t('Remove')}
                    </button>
                  ) : null}
                </li>
              )
            })}
          </ul>
          <p className="field-hint">
            {t('New photos of these albums come by themselves. Photos that are here already stay.')}
          </p>
          <button type="button" className="btn btn--secondary" onClick={() => setOpen('new')}>
            {t('Add albums')}
          </button>
        </>
      ) : null}
      {change.error && permitted ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
      {open ? (
        <RuleDialog
          status={data}
          rule={open === 'new' ? undefined : open}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </section>
  )
}
