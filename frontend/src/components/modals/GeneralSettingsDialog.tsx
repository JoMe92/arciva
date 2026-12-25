import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import AiSettings from '../../features/ai/AiSettings'
import RecognitionSettings from '../../features/things/RecognitionSettings'
import ModalShell from './ModalShell'
import { requireBase } from '../../shared/api/base'
import { request } from '../../shared/api/request'
import AppearanceSettings from '../AppearanceSettings'
import AppLockSettings from '../AppLockSettings'
import BackupSettings from '../BackupSettings'
import DevicesSettings from '../../features/devices/DevicesSettings'
import NetworkSettings from '../NetworkSettings'
import OriginalsSettings from '../OriginalsSettings'
import PairSettings from '../PairSettings'
import UpdateSettings from '../UpdateSettings'
import StorageSettings from '../StorageSettings'
import AccountSettings from '../../features/auth/AccountSettings'
import ServerAccounts from '../../features/auth/ServerAccounts'
import { formatBytes } from '../../shared/formatBytes'

type GeneralSettingsDialogProps = {
  open: boolean
  onClose: () => void
}

const GeneralSettingsDialog: React.FC<GeneralSettingsDialogProps> = ({ open, onClose }) => {
  const { data: originals } = useQuery({
    queryKey: ['originals-size'],
    enabled: open,
    queryFn: () => request<{ photos: number; bytes: number }>('/v1/image-hub/originals'),
  })

  if (!open) return null

  return (
    <ModalShell title="Settings" onClose={onClose}>
      <div className="space-y-6">
        <AppearanceSettings />
        <BackupSettings />
        <AppLockSettings />
        <PairSettings />
        <div className="border-t border-[var(--border,#E1D3B9)] pt-5">
          <AccountSettings />
        </div>
        <ServerAccounts />
        <div className="border-t border-[var(--border,#E1D3B9)] pt-5">
          <AiSettings />
        </div>
        <RecognitionSettings />
        <DevicesSettings onLeave={onClose} />
        <NetworkSettings />
        <UpdateSettings />
        <section className="space-y-3 border-t border-[var(--border,#E1D3B9)] pt-5">
          <h3 className="text-[15px] font-semibold">Switch from another app</h3>
          <p className="text-[13px] text-[var(--text-muted,#6B645B)]">
            Bring your photos from Lightroom, Capture One, Apple Photos, Google Photos and others,
            with ratings, keywords, albums and edits.
          </p>
          <Link
            to="/switch"
            onClick={onClose}
            className="inline-flex h-11 items-center rounded-full border border-[var(--border,#E1D3B9)] px-5 text-[14px] hover:border-[var(--text-muted,#6B645B)]"
          >
            Choose the app
          </Link>
        </section>
        <StorageSettings />
        <OriginalsSettings />
        <section className="space-y-3 border-t border-[var(--border,#E1D3B9)] pt-5">
          <h3 className="text-[15px] font-semibold">Download all originals</h3>
          <p className="text-[13px] text-[var(--text-muted,#6B645B)]">
            One ZIP archive with every photo of the library as it was imported, in a folder for each
            day. Your adjustments are not in it.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {originals?.photos ? (
              <a
                href={requireBase('/v1/image-hub/originals.zip')}
                download
                className="inline-flex h-11 items-center rounded-full bg-[var(--primary,#A56A4A)] px-5 text-[14px] text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)]"
              >
                Download
              </a>
            ) : null}
            <span className="text-[13px] text-[var(--text-muted,#6B645B)]">
              {originals
                ? originals.photos
                  ? `${originals.photos.toLocaleString('en')} photo${originals.photos === 1 ? '' : 's'}, ${formatBytes(originals.bytes)}`
                  : 'There are no photos yet.'
                : null}
            </span>
          </div>
        </section>
      </div>
    </ModalShell>
  )
}

export default GeneralSettingsDialog
