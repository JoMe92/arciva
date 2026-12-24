import React, { useCallback, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import AiSettings from '../../features/ai/AiSettings'
import RecognitionSettings from '../../features/things/RecognitionSettings'
import ModalShell from './ModalShell'
import ExperimentalImageStorageWizard from './ExperimentalImageStorageWizard'
import { requireBase } from '../../shared/api/base'
import { request } from '../../shared/api/request'
import AppearanceSettings from '../AppearanceSettings'
import NetworkSettings from '../NetworkSettings'
import OriginalsSettings from '../OriginalsSettings'
import PairSettings from '../PairSettings'
import StorageSettings from '../StorageSettings'
import AccountSettings from '../../features/auth/AccountSettings'
import { formatBytes } from '../../shared/formatBytes'
import type { ExperimentalStorageStatus } from '../../shared/api/settings'
import {
  useExperimentalStorageSettings,
  useInvalidateExperimentalStorage,
} from '../../shared/settings/experimentalImageStorage'

type GeneralSettingsDialogProps = {
  open: boolean
  onClose: () => void
}

const GeneralSettingsDialog: React.FC<GeneralSettingsDialogProps> = ({ open, onClose }) => {
  const [storageWizardOpen, setStorageWizardOpen] = useState(false)
  const [storageSuccess, setStorageSuccess] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const invalidateExperimentalStorageSettings = useInvalidateExperimentalStorage()
  const experimentalUiEnabled = import.meta.env.DEV
  const {
    data: experimentalStorage,
    isLoading: storageLoading,
    isError: experimentalStorageError,
    error: experimentalStorageErrorValue,
  } = useExperimentalStorageSettings({ enabled: experimentalUiEnabled && open })

  const storageErrorMessage = experimentalStorageError
    ? experimentalStorageErrorValue instanceof Error
      ? experimentalStorageErrorValue.message
      : 'Unable to load experimental image storage settings.'
    : null

  const handleStorageWizardSuccess = useCallback(
    (message: string) => {
      setStorageWizardOpen(false)
      setStorageSuccess(message)
      void invalidateExperimentalStorageSettings()
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
    [invalidateExperimentalStorageSettings, queryClient]
  )

  const handleCopyStoragePath = useCallback((path: string) => {
    if (!path) return
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard
        .writeText(path)
        .then(() => setStorageSuccess('Path copied to clipboard.'))
        .catch(() => setStorageSuccess(`Copied path: ${path}`))
    } else {
      setStorageSuccess(`Copied path: ${path}`)
    }
  }, [])

  const storageStatusBadge = (status: ExperimentalStorageStatus) => {
    if (status === 'available') {
      return (
        <span className="inline-flex items-center rounded-full bg-[var(--success-surface,#ECFDF5)] px-2 py-0.5 text-[11px] text-[var(--success-text,#047857)]">
          Available
        </span>
      )
    }
    if (status === 'missing') {
      return (
        <span className="inline-flex items-center rounded-full bg-[var(--danger-surface,#FDF2F2)] px-2 py-0.5 text-[11px] text-[var(--danger,#C73A37)]">
          Not available
        </span>
      )
    }
    return (
      <span className="inline-flex items-center rounded-full bg-[var(--warning-surface,#FFF7ED)] px-2 py-0.5 text-[11px] text-[var(--warning-text,#92400E)]">
        Not writable
      </span>
    )
  }

  const renderStorageLocations = () => {
    if (!experimentalStorage) {
      if (storageLoading) {
        return (
          <p className="text-[12px] text-[var(--text-muted,#6B645B)]">
            Loading experimental storage info…
          </p>
        )
      }
      if (storageErrorMessage) {
        return <p className="text-[12px] text-[var(--danger,#C73A37)]">{storageErrorMessage}</p>
      }
      return (
        <p className="text-[12px] text-[var(--text-muted,#6B645B)]">
          No storage configuration found yet.
        </p>
      )
    }
    if (!experimentalStorage.locations.length) {
      return (
        <p className="text-[12px] text-[var(--text-muted,#6B645B)]">
          No storage configuration found yet.
        </p>
      )
    }
    if (experimentalStorage.locations.length === 1) {
      const location = experimentalStorage.locations[0]
      return (
        <div className="space-y-2">
          <label className="text-[12px] font-semibold text-[var(--text,#1F1E1B)]">
            Current image storage path (experimental)
          </label>
          <div
            className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-[13px] ${
              location.status === 'available'
                ? 'border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]'
                : 'border-[var(--danger-border,#F7C9C9)] bg-[var(--danger-surface,#FDF2F2)]'
            }`}
          >
            <span className="flex-1 truncate font-mono" title={location.path}>
              {location.path}
            </span>
            <button
              type="button"
              onClick={() => handleCopyStoragePath(location.path)}
              className="text-[12px] font-medium text-[var(--primary,#A56A4A)]"
            >
              Copy
            </button>
          </div>
          <p className="text-[11px] text-[var(--text-muted,#6B645B)]">
            This local folder contains your photo storage (Uploads, Original, Export, etc.) for
            development.
          </p>
          <div className="flex items-center gap-2">
            {storageStatusBadge(location.status)}
            {location.message ? (
              <span className="text-[11px] text-[var(--danger,#C73A37)]">{location.message}</span>
            ) : null}
          </div>
        </div>
      )
    }
    return (
      <div className="space-y-2">
        <p className="text-[12px] font-semibold text-[var(--text,#1F1E1B)]">Active storage paths</p>
        <div className="rounded-3xl border border-[var(--border,#E1D3B9)]">
          <div className="grid grid-cols-[minmax(0,1fr)_120px_160px] gap-3 border-b border-[var(--border,#E1D3B9)] px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
            <span>Path</span>
            <span>Role</span>
            <span>Status</span>
          </div>
          {experimentalStorage.locations.map((location) => (
            <div
              key={location.id}
              className="grid grid-cols-[minmax(0,1fr)_120px_160px] gap-3 border-b border-[var(--border,#E1D3B9)] px-4 py-3 text-[12px] last:border-b-0"
            >
              <div>
                <p className="font-mono text-[12px]" title={location.path}>
                  {location.path}
                </p>
                {location.message ? (
                  <p className="text-[11px] text-[var(--danger,#C73A37)]">{location.message}</p>
                ) : null}
              </div>
              <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted,#6B645B)]">
                {location.role === 'primary' ? 'Primary (new imports)' : 'Secondary'}
              </div>
              <div className="flex items-center gap-2">{storageStatusBadge(location.status)}</div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[var(--text-muted,#6B645B)]">
          Multiple storage locations are currently used for development. This configuration is
          experimental and may not be supported in production.
        </p>
      </div>
    )
  }

  useEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the dialog stays mounted
      setStorageWizardOpen(false)
      setStorageSuccess(null)
    }
  }, [open])

  useEffect(() => {
    if (!storageSuccess) return
    const timeout = window.setTimeout(() => setStorageSuccess(null), 5000)
    return () => window.clearTimeout(timeout)
  }, [storageSuccess])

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
        <PairSettings />
        <div className="border-t border-[var(--border,#E1D3B9)] pt-5">
          <AccountSettings />
        </div>
        <div className="border-t border-[var(--border,#E1D3B9)] pt-5">
          <AiSettings />
        </div>
        <RecognitionSettings />
        <NetworkSettings />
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
        {experimentalUiEnabled ? (
          <section className="mt-8 space-y-4 border-t border-dashed border-[var(--danger-border,#F7C9C9)] pt-6">
            <div className="flex items-center gap-2">
              <h3 className="text-[13px] font-semibold text-[var(--text,#1F1E1B)]">
                Experimental (Developer Only)
              </h3>
              <span className="inline-flex items-center rounded-full bg-[var(--danger-surface,#FDF2F2)] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--danger,#C73A37)]">
                Experimental
              </span>
            </div>
            <div className="space-y-4 rounded-3xl border border-[var(--danger-border,#F7C9C9)] bg-[var(--danger-surface,#FDF2F2)] p-4">
              <div>
                <p className="text-[13px] font-semibold text-[var(--danger,#C73A37)]">
                  ⚠ Experimental feature for local development only. Behavior may change or be
                  removed later.
                </p>
                <p className="text-[12px] text-[var(--text,#1F1E1B)]">
                  Configure where your local PhotoStore (Uploads, Original, Export, etc.) is stored
                  while testing on this machine.
                </p>
              </div>
              {storageSuccess ? (
                <div className="rounded-2xl border border-[var(--success-border,#A7F3D0)] bg-[var(--success-surface,#ECFDF5)] px-3 py-2 text-[12px] text-[var(--success-text,#047857)]">
                  {storageSuccess}
                </div>
              ) : null}
              {experimentalStorage?.warning_active ? (
                <div className="rounded-2xl border border-[var(--danger-border,#F7C9C9)] bg-[var(--danger-surface,#FDF2F2)] px-3 py-2 text-[12px] text-[var(--danger,#C73A37)]">
                  Experimental storage configuration: one or more paths are not available. Some
                  images may be missing until all locations are connected.
                </div>
              ) : null}
              {renderStorageLocations()}
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setStorageWizardOpen(true)}
                  disabled={!experimentalStorage?.enabled || storageLoading}
                  className={`inline-flex h-9 items-center rounded-full px-4 text-[13px] ${
                    !experimentalStorage?.enabled || storageLoading
                      ? 'cursor-not-allowed border border-[var(--border,#E1D3B9)] text-[var(--text-muted,#6B645B)]'
                      : 'border border-[var(--primary,#A56A4A)] bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)] hover:bg-[var(--primary-strong,#8D5336)]'
                  }`}
                >
                  Change image storage location (Experimental)…
                </button>
                <p className="text-[11px] text-[var(--text-muted,#6B645B)]">
                  Use this to test different local photo storage locations. This feature is intended
                  for developers only.
                </p>
                {!experimentalStorage?.enabled ? (
                  <p className="text-[11px] text-[var(--text-muted,#6B645B)]">
                    Disabled in production builds.
                  </p>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}
      </div>
      {experimentalUiEnabled ? (
        <ExperimentalImageStorageWizard
          open={storageWizardOpen}
          onClose={() => setStorageWizardOpen(false)}
          currentSettings={experimentalStorage}
          onSuccess={handleStorageWizardSuccess}
        />
      ) : null}
    </ModalShell>
  )
}

export default GeneralSettingsDialog
