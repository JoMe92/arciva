import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import AiSettings from '../../features/ai/AiSettings'
import RecognitionSettings from '../../features/things/RecognitionSettings'
import ModalShell from './ModalShell'
import LoadFailed from '../LoadFailed'
import Loading from '../Loading'
import Section from '../Section'
import SectionNav from '../SectionNav'
import { useAuth } from '../../features/auth/AuthContext'
import { requireBase } from '../../shared/api/base'
import { fetchOriginalsSize } from '../../shared/api/hub'
import type { SettingsSection } from '../../shared/api/agent'
import AnalogSettings from '../AnalogSettings'
import AppearanceSettings from '../AppearanceSettings'
import AppLockSettings from '../AppLockSettings'
import BackupSettings from '../BackupSettings'
import DevicesSettings from '../../features/devices/DevicesSettings'
import ConnectForm from '../../features/auth/ConnectForm'
import InstallSettings from '../InstallSettings'
import LanguageSettings from '../LanguageSettings'
import GalleryHostSettings from '../../features/galleries/GalleryHostSettings'
import DatabaseSettings from '../DatabaseSettings'
import NetworkSettings from '../NetworkSettings'
import OriginalsSettings from '../OriginalsSettings'
import PairSettings from '../PairSettings'
import { AndroidUpdateSettings } from '../UpdateNotice'
import UpdateSettings from '../UpdateSettings'
import StorageSettings from '../StorageSettings'
import AccountSettings from '../../features/auth/AccountSettings'
import ServerAccounts from '../../features/auth/ServerAccounts'
import { formatBytes } from '../../shared/formatBytes'
import { count, t } from '../../shared/i18n'
import { canDo } from '../../shared/library'
import { allowsServer } from '../../shared/native'

type GeneralSettingsDialogProps = {
  open: boolean
  onClose: () => void
  /** Where to begin, for buttons that lead to one setting. */
  section?: SettingsSection
  /** A new one leads to `section` again. */
  request?: unknown
}

const SECTIONS = [
  { id: 'settings-general', label: t('General') },
  { id: 'settings-account', label: t('Account') },
  { id: 'settings-ai', label: t('AI') },
  { id: 'settings-photos', label: t('Photos') },
  { id: 'settings-sharing', label: t('Sharing') },
  { id: 'settings-server', label: t('Server') },
]

/** A group of settings. `Section` draws the line between them, this one the line above the group. */
const Part = ({ id, children }: { id: string; children: React.ReactNode }) => (
  <div
    id={id}
    className="scroll-mt-4 border-border not-first:mt-6 not-first:border-t not-first:pt-6"
  >
    {children}
  </div>
)

function DownloadOriginals() {
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: ['originals-size'],
    queryFn: fetchOriginalsSize,
  })
  return (
    <Section
      title={t('Download all originals')}
      hint={t(
        'One ZIP archive with every photo of the library as it was imported, in a folder for each day. Your adjustments are not in it.'
      )}
    >
      {isPending ? (
        <Loading>{t('Loading the download size…')}</Loading>
      ) : error ? (
        <LoadFailed onRetry={refetch} busy={isFetching}>
          {t('Could not load the download size. {message}', { message: error.message })}
        </LoadFailed>
      ) : null}
      {data ? (
        <div className="flex flex-wrap items-center gap-3">
          {data.photos ? (
            <a
              href={requireBase('/v1/image-hub/originals.zip')}
              download
              className="btn btn--secondary"
            >
              {t('Download originals')}
            </a>
          ) : null}
          <span className="text-footnote text-text-muted">
            {data.photos
              ? count(data.photos, '{n} photo, {value}', '{n} photos, {value}', {
                  value: formatBytes(data.bytes),
                })
              : t('There are no photos yet.')}
          </span>
        </div>
      ) : null}
    </Section>
  )
}

const GeneralSettingsDialog: React.FC<GeneralSettingsDialogProps> = ({
  open,
  onClose,
  section,
  request: led,
}) => {
  const { user } = useAuth()
  const [hold, setHold] = React.useState(false)

  if (!open) return null

  // Links also leave the dialog, even if its own close buttons are disabled.
  const stay = (event: React.MouseEvent) => event.preventDefault()
  const exitLink = hold
    ? { 'aria-disabled': true, onClick: stay, onContextMenu: stay }
    : { onClick: onClose }

  // Everything else is about the account, the server and what it does.
  const alone = !canDo('server')
  const sections = alone
    ? []
    : SECTIONS.filter(
        ({ id }) => !['settings-server', 'settings-sharing'].includes(id) || user?.is_owner
      )
  return (
    <ModalShell
      title={t('Settings')}
      onClose={onClose}
      closeDisabled={hold}
      done
      footerLeft={
        hold ? (
          <span role="status" className="text-footnote text-text-muted">
            {t('Finish setting up the second factor under Account.')}
          </span>
        ) : null
      }
      nav={
        sections.length ? (
          <SectionNav
            label={t('Parts of the settings')}
            sections={sections}
            // Not everybody has all of them.
            first={sections.find(({ id }) => id === `settings-${section}`)?.id}
            request={led}
          />
        ) : undefined
      }
    >
      <Part id="settings-general">
        <AppearanceSettings />
        <LanguageSettings disabled={hold} />
        <AnalogSettings />
        <AppLockSettings />
        <InstallSettings />
        <AndroidUpdateSettings />
        <PairSettings />
        {alone && allowsServer() ? (
          <Section
            title={t('Connect with your server')}
            hint={t(
              'Your photos, projects and edits stay on this phone. After the login, you decide whether the account gets them.'
            )}
          >
            <ConnectForm className="space-y-3" />
          </Section>
        ) : null}
      </Part>
      {alone ? null : (
        <>
          <Part id="settings-account">
            <AccountSettings keepOpen={setHold} />
          </Part>
          <Part id="settings-ai">
            <AiSettings />
            <RecognitionSettings />
          </Part>
          <Part id="settings-photos">
            <BackupSettings exitLink={exitLink} />
            <StorageSettings />
            <OriginalsSettings />
            <Section
              title={t('Switch from another app')}
              hint={t(
                'Bring your photos from Lightroom, Capture One, Apple Photos, Google Photos and others, with ratings, keywords, albums and edits.'
              )}
            >
              <Link
                to="/switch"
                {...exitLink}
                className="btn btn--secondary aria-disabled:opacity-50"
              >
                {t('Choose the app')}
              </Link>
            </Section>
            <DownloadOriginals />
          </Part>
        </>
      )}
      {user?.is_owner ? (
        <Part id="settings-sharing">
          <GalleryHostSettings />
        </Part>
      ) : null}
      {user?.is_owner ? (
        <Part id="settings-server">
          <ServerAccounts />
          <DevicesSettings exitLink={exitLink} />
          <NetworkSettings />
          <DatabaseSettings />
          <UpdateSettings />
        </Part>
      ) : null}
    </ModalShell>
  )
}

export default GeneralSettingsDialog
