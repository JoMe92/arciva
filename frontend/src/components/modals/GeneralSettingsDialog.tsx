import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import AiSettings from '../../features/ai/AiSettings'
import RecognitionSettings from '../../features/things/RecognitionSettings'
import ModalShell from './ModalShell'
import SectionNav from '../SectionNav'
import { useAuth } from '../../features/auth/AuthContext'
import { requireBase } from '../../shared/api/base'
import { request } from '../../shared/api/request'
import type { SettingsSection } from '../../shared/api/agent'
import AppearanceSettings from '../AppearanceSettings'
import AppLockSettings from '../AppLockSettings'
import BackupSettings from '../BackupSettings'
import DevicesSettings from '../../features/devices/DevicesSettings'
import LanguageSettings from '../LanguageSettings'
import GalleryHostSettings from '../../features/galleries/GalleryHostSettings'
import DatabaseSettings from '../DatabaseSettings'
import NetworkSettings from '../NetworkSettings'
import OriginalsSettings from '../OriginalsSettings'
import PairSettings from '../PairSettings'
import UpdateSettings from '../UpdateSettings'
import StorageSettings from '../StorageSettings'
import AccountSettings from '../../features/auth/AccountSettings'
import ServerAccounts from '../../features/auth/ServerAccounts'
import { formatBytes } from '../../shared/formatBytes'
import { count, t } from '../../shared/i18n'

type GeneralSettingsDialogProps = {
  open: boolean
  onClose: () => void
  /** Where to begin, for buttons that lead to one setting. */
  section?: SettingsSection
}

const SECTIONS = [
  { id: 'settings-general', label: t('General') },
  { id: 'settings-account', label: t('Account') },
  { id: 'settings-ai', label: t('AI') },
  { id: 'settings-photos', label: t('Photos') },
  { id: 'settings-sharing', label: t('Sharing') },
  { id: 'settings-server', label: t('Server') },
]

/** A group of settings. The line above each one comes from here, not only from the setting. */
const Part = ({ id, children }: { id: string; children: React.ReactNode }) => (
  <div
    id={id}
    className="scroll-mt-4 space-y-6 border-border not-first:mt-6 not-first:border-t not-first:pt-6 [&>:first-child]:border-t-0 [&>:first-child]:pt-0"
  >
    {children}
  </div>
)

const GeneralSettingsDialog: React.FC<GeneralSettingsDialogProps> = ({
  open,
  onClose,
  section,
}) => {
  const { user } = useAuth()
  const { data: originals } = useQuery({
    queryKey: ['originals-size'],
    enabled: open,
    queryFn: () => request<{ photos: number; bytes: number }>('/v1/image-hub/originals'),
  })

  if (!open) return null

  const sections = SECTIONS.filter(
    ({ id }) => !['settings-server', 'settings-sharing'].includes(id) || user?.is_owner
  )
  return (
    <ModalShell
      title={t('Settings')}
      onClose={onClose}
      nav={
        <SectionNav
          label={t('Parts of the settings')}
          sections={sections}
          first={section && `settings-${section}`}
        />
      }
    >
      <Part id="settings-general">
        <AppearanceSettings />
        <LanguageSettings />
        <AppLockSettings />
        <PairSettings />
      </Part>
      <Part id="settings-account">
        <AccountSettings />
      </Part>
      <Part id="settings-ai">
        <AiSettings />
        <RecognitionSettings />
      </Part>
      <Part id="settings-photos">
        <BackupSettings onLeave={onClose} />
        <StorageSettings />
        <OriginalsSettings />
        <section className="space-y-3 border-t border-[var(--border,#E1D3B9)] pt-5">
          <h3 className="text-[15px] font-semibold">{t('Switch from another app')}</h3>
          <p className="text-[13px] text-[var(--text-muted,#6B645B)]">
            {t(
              'Bring your photos from Lightroom, Capture One, Apple Photos, Google Photos and others, with ratings, keywords, albums and edits.'
            )}
          </p>
          <Link to="/switch" onClick={onClose} className="btn btn--secondary">
            {t('Choose the app')}
          </Link>
        </section>
        <section className="space-y-3 border-t border-[var(--border,#E1D3B9)] pt-5">
          <h3 className="text-[15px] font-semibold">{t('Download all originals')}</h3>
          <p className="text-[13px] text-[var(--text-muted,#6B645B)]">
            {t(
              'One ZIP archive with every photo of the library as it was imported, in a folder for each day. Your adjustments are not in it.'
            )}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {originals?.photos ? (
              <a
                href={requireBase('/v1/image-hub/originals.zip')}
                download
                className="btn btn--primary"
              >
                {t('Download')}
              </a>
            ) : null}
            <span className="text-[13px] text-[var(--text-muted,#6B645B)]">
              {originals
                ? originals.photos
                  ? count(originals.photos, '{n} photo, {value}', '{n} photos, {value}', {
                      value: formatBytes(originals.bytes),
                    })
                  : t('There are no photos yet.')
                : null}
            </span>
          </div>
        </section>
      </Part>
      {user?.is_owner ? (
        <Part id="settings-sharing">
          <GalleryHostSettings />
        </Part>
      ) : null}
      {user?.is_owner ? (
        <Part id="settings-server">
          <ServerAccounts />
          <DevicesSettings onLeave={onClose} />
          <NetworkSettings />
          <DatabaseSettings />
          <UpdateSettings />
        </Part>
      ) : null}
    </ModalShell>
  )
}

export default GeneralSettingsDialog
