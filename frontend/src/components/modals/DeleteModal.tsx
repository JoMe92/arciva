import React, { useMemo, useState } from 'react'
import Field from '../Field'
import ModalShell from './ModalShell'
import OptionCards from '../OptionCards'
import type { Project } from '../../features/projects/types'
import { rich, count, t } from '../../shared/i18n'
import { knownCountLabel } from '../../shared/countPhotos'
import { canDo } from '../../shared/library'

type DeleteModalProps = {
  open: boolean
  project: Project | null
  onClose: () => void
  onConfirm: (payload: { confirmTitle: string; deleteAssets: boolean }) => void
  busy?: boolean
  error?: string | null
}

const PHOTOS: { value: 'keep' | 'delete'; title: string; text: string }[] = [
  {
    value: 'keep',
    title: t('Keep photos in the library'),
    text: t('You can still reuse them in other projects later.'),
  },
  {
    value: 'delete',
    title: t('Move photos to the trash'),
    text: t('Photos that another project uses stay. The trash is emptied after a while.'),
  },
]

const DeleteModalContent: React.FC<Omit<DeleteModalProps, 'open'> & { project: Project }> = ({
  project,
  onClose,
  onConfirm,
  busy = false,
  error = null,
}) => {
  const [confirmation, setConfirmation] = useState('')
  const [deleteAssets, setDeleteAssets] = useState(false)
  // Without a server, there is no trash of Arciva.
  const canTrash = canDo('trash')

  const normalizedTitle = useMemo(
    () => (project?.title ? project.title.trim() : ''),
    [project?.title]
  )

  const confirmationMatches = confirmation.trim() === normalizedTitle

  const submit = () => {
    if (busy || !confirmationMatches) return
    onConfirm({ confirmTitle: confirmation.trim(), deleteAssets })
  }

  return (
    <ModalShell
      title={t('Delete project')}
      onClose={busy ? () => {} : onClose}
      onPrimary={submit}
      primaryLabel={busy ? t('Deleting…') : t('Delete project')}
      primaryDisabled={!confirmationMatches || busy}
      danger
      headerRight={
        <span className="badge">
          {knownCountLabel(project.assetCount ?? 0, project.serverMissing)}
        </span>
      }
    >
      <div className="space-y-4">
        <div className="message message--danger">
          <p className="font-medium">{t('This action cannot be undone.')}</p>
          <p>
            {canTrash
              ? rich(
                  'The ratings, edits and versions that the photos have in <0>{title}</0> are lost. The original photos stay, unless you choose otherwise below.',
                  [<strong />],
                  { title: project.title }
                )
              : rich(
                  'The ratings, edits and versions that the photos have in <0>{title}</0> are lost. The photos stay in Arciva and in the gallery. New photos of its albums belong to no project then.',
                  [<strong />],
                  { title: project.title }
                )}
          </p>
        </div>
        <Field
          label={rich('Type <0>“{normalizedTitle}”</0> to confirm', [<strong />], {
            normalizedTitle,
          })}
        >
          {(field) => (
            <input
              {...field}
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              disabled={busy}
              autoComplete="off"
              placeholder={normalizedTitle}
            />
          )}
        </Field>
        {canTrash ? (
          <OptionCards
            legend={t('Photos of this project')}
            name="delete-assets"
            options={PHOTOS}
            value={deleteAssets ? 'delete' : 'keep'}
            disabled={busy}
            onChange={(value) => setDeleteAssets(value === 'delete')}
          />
        ) : null}
        {error && (
          <p role="alert" className="message message--danger">
            {error}
          </p>
        )}
      </div>
    </ModalShell>
  )
}

const DeleteModal: React.FC<DeleteModalProps> = ({ open, project, ...rest }) => {
  if (!open || !project) return null
  return <DeleteModalContent project={project} {...rest} />
}

export default DeleteModal
