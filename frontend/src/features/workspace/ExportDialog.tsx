import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { SkippedPhotos } from './SkippedPhotos'
import {
  exportAsImages,
  exportSelectedPhotos,
  type ExportedFile,
  type ExportPhotosPayload,
} from '../../shared/api/exports'
import { triggerBrowserDownload } from '../../shared/downloads'
import { useHomeWaiting } from '../../shared/hooks/useHomeWaiting'
import { isConnected, subscribeConnection } from '../../shared/offline'
import { canShare, prefersSharing } from '../../shared/share'
import { CheckIcon, ChevronRightIcon } from './components/icons'
import {
  EXPORT_PURPOSES,
  findPreset,
  lastExportSettings,
  rememberExportSettings,
  useExportPresets,
  type ExportSettingsSnapshot,
} from './exportPresets'
import { ExportSettingsForm, exportSettingsError } from './ExportSettingsForm'
import { DEVICE_EDGE, DEVICE_MEGAPIXELS, type exportOnDevice } from './deviceExport'
import type { Photo } from './types'
import { rich, count as countOf, t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'

/** Share sheets take no more files than this at once. */
const MAX_SHARED = 10
const SHOWN_PHOTOS = 12

export type ExportablePhoto = Pick<Photo, 'id' | 'thumbSrc' | 'pairedAssetType' | 'onPhone'> & {
  /** The photo has edits that the library does not show. */
  edited?: boolean
}

type ExportDialogProps = {
  isOpen: boolean
  photos: ExportablePhoto[]
  /** The photos are all that are shown, not a selection. */
  everything?: boolean
  /** More photos are on their way. The export waits for them. */
  incomplete?: boolean
  /** Null for photos of the library. */
  projectId: string | null
  /** Leads to the image for social media, if one can be made of these photos. */
  onSocialImage?: () => void
  onClose: () => void
  /** Makes the files without the server: without a connection, and for photos it does not have. */
  onDevice?: (
    settings: ExportSettingsSnapshot,
    options: Parameters<typeof exportOnDevice>[3]
  ) => Promise<File[]>
}

type Result = { count: number; images: File[]; download: ExportedFile[]; toHome?: boolean }

const pill = 'inline-flex h-11 items-center justify-center rounded-full border px-5 text-[14px]'
const quiet = `${pill} border-[var(--border,#E1D3B9)]`
const primary = `${pill} border-transparent bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)] disabled:opacity-50`

export function ExportDialog({ isOpen, ...props }: ExportDialogProps) {
  // Each export starts afresh.
  return isOpen ? createPortal(<ExportContent {...props} />, document.body) : null
}

function ExportContent({
  photos,
  everything = false,
  incomplete = false,
  projectId,
  onSocialImage,
  onClose,
  onDevice,
}: Omit<ExportDialogProps, 'isOpen'>) {
  const formId = useId()
  const connected = useSyncExternalStore(subscribeConnection, isConnected)
  const onlyHere = photos.filter(({ onPhone }) => onPhone).length
  const make = connected && !onlyHere ? undefined : onDevice
  const { presets, addPreset, removePreset } = useExportPresets()
  const [settings, setSettings] = useState(() => {
    const last = lastExportSettings()
    // The phone makes nothing else.
    return onlyHere ? { ...last, outputFormat: 'JPEG' as const } : last
  })
  const [includeEdits, setIncludeEdits] = useState(true)
  const purposes = [...EXPORT_PURPOSES, ...presets].filter(
    ({ settings: { outputFormat } }) => !onlyHere || outputFormat === 'JPEG'
  )
  const home = useHomeWaiting()
  const [wantsHome, setWantsHome] = useState(false)
  const offersHome = home.connected && !make
  const toHome = wantsHome && offersHome
  const [settingsOpen, setSettingsOpen] = useState(() => !findPreset(presets, settings))
  const [presetName, setPresetName] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [skipped, setSkipped] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])
  useEffect(() => () => result?.download.forEach(({ url }) => URL.revokeObjectURL(url)), [result])

  const chosen = findPreset(presets, settings)
  const ownPreset = presets.find((preset) => preset.id === chosen?.id)
  const change = (patch: Partial<ExportSettingsSnapshot>) =>
    setSettings((prev) => ({ ...prev, ...patch }))

  const count = photos.length
  const counted = countPhotos(count)
  const title = incomplete
    ? t('Export all photos')
    : everything
      ? t('Export all {counted}', { counted })
      : t('Export {counted}', { counted })
  const asImages =
    !toHome &&
    (Boolean(make) ||
      (!settings.contactSheetEnabled && (count === 1 || (count <= MAX_SHARED && prefersSharing()))))

  const download = (files: Result['download']) =>
    files.forEach(({ url, filename }) => triggerBrowserDownload(url, filename))

  const start = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!count || incomplete || exportSettingsError(settings)) return
    const controller = new AbortController()
    abortRef.current = controller
    setError(null)
    setSkipped([])
    setProgress({ completed: 0, total: count })
    rememberExportSettings(settings)
    const payload: ExportPhotosPayload = {
      projectId,
      photoIds: photos.map((photo) => photo.id),
      ...settings,
      includeEdits,
      toHome,
    }
    const options = { signal: controller.signal, onProgress: setProgress, onSkipped: setSkipped }
    try {
      let next: Result
      if (asImages) {
        const images = await (make ? make(settings, options) : exportAsImages(payload, options))
        next = {
          count,
          images,
          download: images.map((file) => ({ url: URL.createObjectURL(file), filename: file.name })),
        }
      } else {
        const file = await exportSelectedPhotos(payload, options)
        next = { count, images: [], download: [file], toHome }
      }
      setResult(next)
      if (!toHome && !(prefersSharing() && canShare(next.images))) download(next.download)
    } catch (reason) {
      if (controller.signal.aborted) return
      setError(reason instanceof Error ? reason.message : t('The export failed.'))
    } finally {
      setProgress(null)
    }
  }

  const share = async () => {
    try {
      setError(null)
      await navigator.share({ files: result!.images })
    } catch (reason) {
      // Closing the share sheet is not a failure.
      if ((reason as Error)?.name === 'AbortError') return
      setError(t('This device could not share the photos. The download still works.'))
    }
  }

  if (result) {
    const shareable = canShare(result.images)
    const downloaded = !(prefersSharing() && shareable)
    return (
      <ModalShell
        title={t('Export ready')}
        subtitle={`${countPhotos(result.count - skipped.length)}${result.images.length || result.toHome ? '' : ` ${t('in a ZIP archive')}`}`}
        onClose={onClose}
        footerRight={
          <button type="button" onClick={onClose} className={quiet}>
            {t('Done')}
          </button>
        }
      >
        <div className="flex flex-col items-center gap-3 py-4 text-center short:py-1">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[var(--river-100,#DCEDEC)] text-[var(--river-700,#2C5B58)] short:hidden">
            <CheckIcon className="h-7 w-7" aria-hidden="true" />
          </span>
          <SkippedPhotos names={skipped} />
          <p className="text-[14px]">
            {result.toHome
              ? home.there
                ? countOf(
                    result.count - skipped.length,
                    'It goes to the folder arciva-exports of your storage at home.',
                    'They go to the folder arciva-exports of your storage at home.'
                  )
                : countOf(
                    result.count - skipped.length,
                    'It goes to the folder arciva-exports of your storage at home, as soon as it is connected again. This has to be within a day.',
                    'They go to the folder arciva-exports of your storage at home, as soon as it is connected again. This has to be within a day.'
                  )
              : downloaded
                ? t('The download has started.')
                : countOf(
                    result.count - skipped.length,
                    'Send it to an app, or save it to the photos of this device.',
                    'Send them to an app, or save them to the photos of this device.'
                  )}
          </p>
          <div className="flex w-full flex-wrap justify-center gap-2">
            {shareable ? (
              <button type="button" onClick={() => void share()} className={primary}>
                {t('Share or save to photos')}
              </button>
            ) : null}
            <button type="button" onClick={() => download(result.download)} className={quiet}>
              {downloaded && !result.toHome ? t('Download again') : t('Download')}
            </button>
          </div>
          {error ? (
            <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
              {error}
            </p>
          ) : null}
        </div>
      </ModalShell>
    )
  }

  if (progress) {
    return (
      <ModalShell
        title={t('Exporting…')}
        onClose={onClose}
        closeDisabled
        footerRight={
          <button type="button" onClick={() => abortRef.current?.abort()} className={quiet}>
            {t('Cancel export')}
          </button>
        }
      >
        <div className="py-4 short:py-1">
          <div
            role="progressbar"
            aria-label={t('Exported photos')}
            aria-valuenow={progress.completed}
            aria-valuemin={0}
            aria-valuemax={progress.total}
            className="h-2 overflow-hidden rounded-full bg-[var(--border,#E1D3B9)]"
          >
            <div
              className="h-full rounded-full bg-[var(--primary,#A56A4A)] transition-[width]"
              style={{ width: `${(100 * progress.completed) / progress.total}%` }}
            />
          </div>
          <p className="mt-2 text-[14px] text-[var(--text-muted,#6B645B)]">
            {t('{completed} of {total} photos', {
              completed: progress.completed,
              total: progress.total,
            })}
          </p>
        </div>
      </ModalShell>
    )
  }

  return (
    <ModalShell
      title={title}
      onClose={onClose}
      formId={formId}
      primaryLabel={t('Export')}
      primaryDisabled={!count || incomplete || Boolean(exportSettingsError(settings))}
    >
      <form id={formId} onSubmit={start} className="space-y-4">
        {incomplete ? (
          <p role="status" className="message">
            {t('Not all photos are loaded yet. The export can start as soon as they are.')}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
            {error}
          </p>
        ) : null}
        {make ? (
          <p className="message">
            {connected
              ? countOf(
                  onlyHere,
                  '{n} photo is only on this phone, so the phone makes the files itself: JPEG with your edits, from its own photos with up to {DEVICE_MEGAPIXELS} megapixels, from all others with up to {DEVICE_EDGE} pixels. Videos, watermarks and contact sheets need the server.',
                  '{n} photos are only on this phone, so the phone makes the files itself: JPEG with your edits, from its own photos with up to {DEVICE_MEGAPIXELS} megapixels, from all others with up to {DEVICE_EDGE} pixels. Videos, watermarks and contact sheets need the server.',
                  { DEVICE_MEGAPIXELS, DEVICE_EDGE }
                )
              : t(
                  'Without a connection, this phone makes JPEG files with your edits: from its own photos with up to {DEVICE_MEGAPIXELS} megapixels, from all others with up to {DEVICE_EDGE} pixels. Watermarks and contact sheets need the server.',
                  { DEVICE_MEGAPIXELS, DEVICE_EDGE }
                )}
          </p>
        ) : null}
        <div className="flex gap-1.5 overflow-hidden short:hidden" aria-hidden="true">
          {photos.slice(0, SHOWN_PHOTOS).map((photo) => (
            <span
              key={photo.id}
              className="h-12 w-12 flex-none overflow-hidden rounded-lg bg-[var(--placeholder-bg-beige,#F3EBDD)]"
            >
              {photo.thumbSrc ? (
                <img src={photo.thumbSrc} alt="" className="h-full w-full object-cover" />
              ) : null}
            </span>
          ))}
        </div>

        <fieldset className="grid gap-2 short:grid-cols-3 sm:grid-cols-3">
          <legend className="sr-only">{t('Purpose')}</legend>
          {purposes.map((item) => (
            <label
              key={item.id}
              className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-2xl border border-[var(--border,#E1D3B9)] px-3 py-2.5 has-checked:border-[var(--primary,#A56A4A)] has-checked:bg-[var(--surface-subtle,#FBF7EF)] has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-focus"
            >
              <input
                type="radio"
                name="purpose"
                checked={chosen?.id === item.id}
                onChange={() =>
                  setSettings({
                    ...item.settings,
                    // Only a preset of one's own decides about the place.
                    includeLocation:
                      ('hint' in item ? undefined : item.settings.includeLocation) ??
                      settings.includeLocation,
                  })
                }
                className="mt-0.5 accent-[var(--primary,#A56A4A)]"
              />
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold">{item.name}</span>
                {'hint' in item ? (
                  <span className="block text-[12px] text-[var(--text-muted,#6B645B)]">
                    {item.hint as string}
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </fieldset>
        {onSocialImage ? (
          <button
            type="button"
            onClick={onSocialImage}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-2xl border border-border px-3 py-2.5 text-left hover:border-text-muted"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold">{t('Social media image')}</span>
              <span className="block text-[12px] text-text-muted">
                {t('With a frame or filled, for posts and stories: 4:5, 3:4, 1:1, 9:16')}
              </span>
            </span>
            <ChevronRightIcon className="h-4 w-4 flex-none" aria-hidden="true" />
          </button>
        ) : null}

        {photos.some((photo) => photo.edited) ? (
          <label className="flex min-h-11 items-center gap-2.5 text-[14px]">
            <input
              type="checkbox"
              checked={includeEdits}
              onChange={(event) => setIncludeEdits(event.target.checked)}
              className="flex-none accent-[var(--primary,#A56A4A)]"
            />
            <span>
              {count === 1
                ? rich('With my edits<0>From the project it was added to last</0>', [
                    <span className="block text-[12px] text-[var(--text-muted,#6B645B)]" />,
                  ])
                : rich('With my edits<0>From the project each photo was added to last</0>', [
                    <span className="block text-[12px] text-[var(--text-muted,#6B645B)]" />,
                  ])}
            </span>
          </label>
        ) : null}

        <label className="flex min-h-11 items-center gap-2.5 text-[14px]">
          <input
            type="checkbox"
            checked={settings.includeLocation}
            onChange={(event) => change({ includeLocation: event.target.checked })}
            className="accent-[var(--primary,#A56A4A)]"
          />
          {countOf(count, 'Include where it was taken', 'Include where they were taken')}
        </label>

        {offersHome ? (
          <label className="flex min-h-11 items-center gap-2.5 text-[14px]">
            <input
              type="checkbox"
              checked={wantsHome}
              onChange={(event) => setWantsHome(event.target.checked)}
              className="flex-none accent-[var(--primary,#A56A4A)]"
            />
            <span>
              {rich(
                'Store on the storage at home<0>In the folder arciva-exports, instead of a download</0>',
                [<span className="block text-[12px] text-[var(--text-muted,#6B645B)]" />]
              )}
            </span>
          </label>
        ) : null}

        <details
          className="group rounded-2xl border border-[var(--border,#E1D3B9)]"
          open={settingsOpen}
          onToggle={(event) => setSettingsOpen(event.currentTarget.open)}
        >
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[14px] font-semibold">
            <ChevronRightIcon
              className="h-4 w-4 transition-transform group-open:rotate-90"
              aria-hidden="true"
            />
            {chosen ? t('Settings') : t('Own settings')}
          </summary>
          <div className="space-y-3 px-3 pb-3">
            <ExportSettingsForm
              settings={settings}
              onChange={change}
              hasPairs={photos.some((photo) => photo.pairedAssetType)}
            />
            {presetName !== null ? (
              <div className="flex gap-2">
                <input
                  autoFocus
                  aria-label={t('Name of the preset')}
                  placeholder={t('Name of the preset')}
                  value={presetName}
                  onChange={(event) => setPresetName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return
                    // Enter would start the export.
                    event.preventDefault()
                    if (!presetName.trim()) return
                    addPreset(presetName, settings)
                    setPresetName(null)
                  }}
                  className="h-11 min-w-0 flex-1 rounded-[14px] border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 text-[14px]"
                />
                <button
                  type="button"
                  disabled={!presetName.trim()}
                  onClick={() => {
                    addPreset(presetName, settings)
                    setPresetName(null)
                  }}
                  className={`${quiet} disabled:opacity-50`}
                >
                  {t('Save')}
                </button>
              </div>
            ) : ownPreset ? (
              <button type="button" onClick={() => removePreset(ownPreset.id)} className={quiet}>
                {t('Delete preset “{name}”', { name: ownPreset.name })}
              </button>
            ) : chosen ? null : (
              <button type="button" onClick={() => setPresetName('')} className={quiet}>
                {t('Save as preset…')}
              </button>
            )}
          </div>
        </details>

        <p className="text-[13px] text-[var(--text-muted,#6B645B)]">
          {toHome
            ? t('You find the files in a folder at home.')
            : asImages
              ? countOf(count, 'You get an image file.', 'You get image files.')
              : t('You get a ZIP archive with all files.')}
        </p>
      </form>
    </ModalShell>
  )
}

export default ExportDialog
