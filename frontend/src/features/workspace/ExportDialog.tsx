import DeleteQuestion from '../../components/DeleteQuestion'
import Disclosure from '../../components/Disclosure'
import Field from '../../components/Field'
import List, { ListRow } from '../../components/List'
import OptionCards from '../../components/OptionCards'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { SkippedPhotos } from './SkippedPhotos'
import {
  exportAsImages,
  exportSelectedPhotos,
  type ExportedFile,
  type ExportPhotosPayload,
} from '../../shared/api/exports'
import { usePicture } from '../../shared/mobileData'
import { triggerBrowserDownload } from '../../shared/downloads'
import { useHomeWaiting } from '../../shared/hooks/useHomeWaiting'
import { isConnected, subscribeConnection } from '../../shared/offline'
import { canShare, prefersSharing } from '../../shared/share'
import { CheckIcon } from './components/icons'
import {
  EXPORT_PURPOSES,
  deviceSettings,
  findPreset,
  lastExportSettings,
  rememberExportSettings,
  useExportPresets,
  worksOnDevice,
  type DeviceExportSettings,
  type ExportSettingsSnapshot,
} from './exportPresets'
import { ExportSettingsForm, exportSettingsError, longEdgeError } from './ExportSettingsForm'
import { DEVICE_EDGE, DEVICE_MEGAPIXELS, type exportOnDevice } from './deviceExport'
import type { Photo } from './types'
import { rich, count as countOf, t } from '../../shared/i18n'
import {
  needsServer,
  deliverImages,
  isNative,
  releaseImages,
  type DeviceImage,
} from '../../shared/native'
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
  /** The small picture of a photo with its edits. The library has only the files. */
  pictureOf?: (id: string) => ReactNode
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
    settings: DeviceExportSettings,
    options: Parameters<typeof exportOnDevice>[3]
  ) => Promise<DeviceImage[]>
}

type Result = {
  device?: DeviceImage[]
  count: number
  images: File[]
  download: ExportedFile[]
  toHome?: boolean
}

export function ExportDialog({ isOpen, ...props }: ExportDialogProps) {
  // Each export starts afresh.
  return isOpen ? createPortal(<ExportContent {...props} />, document.body) : null
}

/** Losing the connection must not replace a server preset or a half-written name. */
function useExportDraft(device: boolean) {
  const [settings, setSettings] = useState(() => lastExportSettings(device))
  const [deleting, setDeleting] = useState(false)
  const [presetName, setPresetName] = useState<string | null>(null)
  return { settings, setSettings, deleting, setDeleting, presetName, setPresetName }
}

function ExportContent({
  photos,
  pictureOf,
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
  const device = Boolean(make)
  const { presets, addPreset, removePreset } = useExportPresets()
  const serverDraft = useExportDraft(false)
  const phoneDraft = useExportDraft(true)
  const { settings, setSettings, deleting, setDeleting, presetName, setPresetName } = device
    ? phoneDraft
    : serverDraft
  const [includeEdits, setIncludeEdits] = useState(true)
  const choices = [...EXPORT_PURPOSES, ...presets]
  const purposes = device ? choices.filter(worksOnDevice) : choices
  const chosen = findPreset(purposes, settings)
  const home = useHomeWaiting()
  const [wantsHome, setWantsHome] = useState(false)
  const offersHome = home.connected && !device
  const toHome = wantsHome && offersHome
  const [settingsOpen, setSettingsOpen] = useState(!chosen)
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [skipped, setSkipped] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])
  useEffect(
    () => () => {
      result?.download.forEach(({ url }) => URL.revokeObjectURL(url))
      if (result?.device) void releaseImages(result.device)
    },
    [result]
  )

  const ownPreset = presets.find((preset) => preset.id === chosen?.id)
  const hiddenName =
    device && presets.some((preset) => preset.name === presetName?.trim() && !worksOnDevice(preset))
  const savePreset = () => {
    if (!presetName?.trim() || hiddenName) return
    addPreset(presetName, settings)
    setPresetName(null)
  }
  const change = (patch: Partial<ExportSettingsSnapshot>) =>
    setSettings((prev) => ({ ...prev, ...patch }))

  const count = photos.length
  const settingsError = device ? longEdgeError(settings) : exportSettingsError(settings)
  const canExport = count > 0 && !incomplete && !settingsError
  const counted = countPhotos(count)
  const title = incomplete
    ? t('Export all photos')
    : everything
      ? t('Export all {counted}', { counted })
      : t('Export {counted}', { counted })
  const asImages =
    !toHome &&
    (device ||
      (!settings.contactSheetEnabled && (count === 1 || (count <= MAX_SHARED && prefersSharing()))))

  const download = ({ device, download }: Result) => {
    if (device) {
      setError(null)
      setSaving(true)
      void deliverImages(device, 'save')
        .then(() => setSaved(true))
        .catch(() => setError(t('The file could not be saved.')))
        .finally(() => setSaving(false))
    } else {
      download.forEach(({ url, filename }) => triggerBrowserDownload(url, filename))
    }
  }

  const start = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canExport) return
    const controller = new AbortController()
    abortRef.current = controller
    setError(null)
    setSkipped([])
    setProgress({ completed: 0, total: count })
    rememberExportSettings(settings, device)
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
        const images = await (make
          ? make(deviceSettings(settings), options)
          : exportAsImages(payload, options))
        const browser = images.filter((file): file is File => !('nativeId' in file))
        next =
          browser.length !== images.length
            ? { count, images: [], device: images, download: [] }
            : {
                count,
                images: browser,
                download: browser.map((file) => ({
                  url: URL.createObjectURL(file),
                  filename: file.name,
                })),
              }
      } else {
        const file = await exportSelectedPhotos(payload, options)
        next = { count, images: [], download: [file], toHome }
      }
      if (controller.signal.aborted && next.device) void releaseImages(next.device)
      controller.signal.throwIfAborted()
      setResult(next)
      if (!toHome && !next.device && !(prefersSharing() && canShare(next.images))) download(next)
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
      if (result!.device) await deliverImages(result!.device, 'share')
      else await navigator.share({ files: result!.images })
    } catch (reason) {
      // Closing the share sheet is not a failure.
      if ((reason as Error)?.name === 'AbortError') return
      setError(t('This device could not share the photos. The download still works.'))
    }
  }

  if (result) {
    const shareable = result.device ? result.device.length <= MAX_SHARED : canShare(result.images)
    // In the app, the phone may still be asking about mobile data or saving the file.
    const downloaded = !isNative() && !result.device && !(prefersSharing() && shareable)
    return (
      <ModalShell
        title={t('Export ready')}
        subtitle={`${countPhotos(result.count - skipped.length)}${result.device || result.images.length || result.toHome ? '' : ` ${t('in a ZIP archive')}`}`}
        onClose={onClose}
        footerRight={
          <button type="button" onClick={onClose} className="btn btn--secondary">
            {t('Done')}
          </button>
        }
      >
        <div className="flex flex-col items-center gap-3 py-4 text-center short:py-1">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-surface-muted text-text short:hidden">
            <CheckIcon className="h-7 w-7" aria-hidden="true" />
          </span>
          <SkippedPhotos names={skipped} />
          <p className="text-body">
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
              : result.device
                ? saved
                  ? t('Saved in the Arciva album.')
                  : t('Save a copy in the Arciva album on this phone.')
                : downloaded
                  ? t('The download has started.')
                  : !shareable
                    ? t('The file is ready.')
                    : countOf(
                        result.count - skipped.length,
                        'Send it to an app, or save it to the photos of this device.',
                        'Send them to an app, or save them to the photos of this device.'
                      )}
          </p>
          <div className="flex w-full flex-wrap justify-center gap-2">
            {shareable ? (
              <button
                type="button"
                onClick={() => void share()}
                className={result.device ? 'btn btn--secondary' : 'btn btn--primary'}
              >
                {result.device ? t('Share') : t('Share or save to photos')}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => download(result)}
              disabled={saving || saved}
              className={result.device ? 'btn btn--primary' : 'btn btn--secondary'}
            >
              {result.device
                ? t('Save to photos')
                : downloaded && !result.toHome
                  ? t('Download again')
                  : t('Download')}
            </button>
          </div>
          {error ? (
            <p role="alert" className="message message--danger">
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
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="btn btn--secondary"
          >
            {t('Cancel export')}
          </button>
        }
      >
        <div className="py-4 short:py-1">
          <progress
            aria-label={t('Exported photos')}
            max={Math.max(progress.total, 1)}
            value={progress.completed}
          />
          <p className="mt-1.5 text-footnote tabular-nums text-text-muted">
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
      primaryLabel={device ? t('Export as JPEG') : t('Export')}
      primaryDisabled={!canExport}
    >
      {/* The settings say what is wrong. A slider may stand between two steps. */}
      <form id={formId} noValidate onSubmit={start} className="space-y-4">
        {incomplete ? (
          <p role="status" className="message">
            {t('Not all photos are loaded yet. The export can start as soon as they are.')}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="message message--danger">
            {error}
          </p>
        ) : null}
        <p role="status" className={device ? 'message' : 'sr-only'}>
          {device ? (
            <>
              {needsServer()
                ? t('This phone exports JPEG files with your edits.')
                : connected
                  ? countOf(
                      onlyHere,
                      '{n} photo is only on this phone. The phone exports all photos as JPEG with your edits.',
                      '{n} photos are only on this phone. The phone exports all photos as JPEG with your edits.'
                    )
                  : t('Without a connection, this phone exports JPEG files with your edits.')}{' '}
              {t(
                'Only settings and presets for quality and size are available. Videos, location, watermarks and contact sheets need a server.'
              )}
            </>
          ) : (
            t('The server will export the photos with the settings below.')
          )}
        </p>
        <div className="flex gap-1.5 overflow-hidden short:hidden" aria-hidden="true">
          {photos.slice(0, SHOWN_PHOTOS).map((photo) => (
            <span
              key={photo.id}
              className="relative h-12 w-12 flex-none overflow-hidden rounded-lg bg-(--placeholder-bg-beige)"
            >
              {pictureOf ? pictureOf(photo.id) : <SmallPicture src={photo.thumbSrc} />}
            </span>
          ))}
        </div>

        <OptionCards
          legend={t('Purpose')}
          name="purpose"
          options={purposes.map((item) =>
            device && item.id === 'full'
              ? {
                  value: item.id,
                  title: t('Largest available size'),
                  text: t(
                    'Up to {DEVICE_MEGAPIXELS} megapixels from originals on this phone or {DEVICE_EDGE} px from previews.',
                    { DEVICE_MEGAPIXELS, DEVICE_EDGE }
                  ),
                }
              : {
                  value: item.id,
                  title: item.name,
                  text: 'hint' in item ? (item.hint as string) : undefined,
                }
          )}
          value={chosen?.id ?? null}
          onChange={(id) => {
            const item = purposes.find((purpose) => purpose.id === id)!
            setSettings({
              ...item.settings,
              // Only a preset of one's own decides about the place.
              includeLocation:
                ('hint' in item ? undefined : item.settings.includeLocation) ??
                settings.includeLocation,
            })
          }}
        />
        {onSocialImage ? (
          <List>
            <ListRow
              title={t('Social media image…')}
              detail={t('With a frame or filled, for posts and stories: 4:5, 3:4, 1:1, 9:16')}
              onOpen={onSocialImage}
            />
          </List>
        ) : null}

        {!device && photos.some((photo) => photo.edited) ? (
          <label className="flex min-h-control items-center gap-2.5 text-body">
            <input
              type="checkbox"
              checked={includeEdits}
              onChange={(event) => setIncludeEdits(event.target.checked)}
              className="flex-none accent-primary"
            />
            <span>
              {count === 1
                ? rich('With my edits<0>From the project it was added to last</0>', [
                    <span className="field-hint block" />,
                  ])
                : rich('With my edits<0>From the project each photo was added to last</0>', [
                    <span className="field-hint block" />,
                  ])}
            </span>
          </label>
        ) : null}

        {!device ? (
          <label className="flex min-h-control items-center gap-2.5 text-body">
            <input
              type="checkbox"
              checked={settings.includeLocation}
              onChange={(event) => change({ includeLocation: event.target.checked })}
              className="flex-none accent-primary"
            />
            {countOf(count, 'Include where it was taken', 'Include where they were taken')}
          </label>
        ) : null}

        {offersHome ? (
          <label className="flex min-h-control items-center gap-2.5 text-body">
            <input
              type="checkbox"
              checked={wantsHome}
              onChange={(event) => setWantsHome(event.target.checked)}
              className="flex-none accent-primary"
            />
            <span>
              {rich(
                'Store on the storage at home<0>In the folder arciva-exports, instead of a download</0>',
                [<span className="field-hint block" />]
              )}
            </span>
          </label>
        ) : null}

        <Disclosure
          title={chosen ? t('Settings') : t('Own settings')}
          open={settingsOpen}
          onToggle={setSettingsOpen}
        >
          <ExportSettingsForm
            settings={settings}
            device={device}
            onChange={change}
            hasPairs={photos.some((photo) => photo.pairedAssetType)}
          />
          {presetName !== null ? (
            <Field
              label={t('Name of the preset')}
              error={hiddenName ? t('A server preset has this name. Choose another name.') : null}
            >
              {(field) => (
                <div className="flex gap-2">
                  <input
                    {...field}
                    className={`${field.className} min-w-0 flex-1`}
                    autoFocus
                    type="text"
                    autoComplete="off"
                    enterKeyHint="done"
                    value={presetName}
                    onChange={(event) => setPresetName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return
                      // Enter would start the export.
                      event.preventDefault()
                      savePreset()
                    }}
                  />
                  <button
                    type="button"
                    disabled={!presetName.trim() || hiddenName}
                    onClick={savePreset}
                    className="btn btn--secondary"
                  >
                    {t('Save')}
                  </button>
                </div>
              )}
            </Field>
          ) : ownPreset ? (
            deleting ? (
              <DeleteQuestion
                deleteLabel={t('Delete the preset')}
                onKeep={() => setDeleting(false)}
                onDelete={() => {
                  setDeleting(false)
                  removePreset(ownPreset.id)
                }}
              >
                {t('The preset “{name}” will be deleted for good.', { name: ownPreset.name })}
              </DeleteQuestion>
            ) : (
              <button
                type="button"
                onClick={() => setDeleting(true)}
                className="btn btn--danger-plain"
              >
                {t('Delete preset “{name}”…', { name: ownPreset.name })}
              </button>
            )
          ) : chosen ? null : (
            <button type="button" onClick={() => setPresetName('')} className="btn btn--secondary">
              {t('Save as preset…')}
            </button>
          )}
        </Disclosure>

        <p className="text-footnote text-text-muted">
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

/** Nothing instead of a broken picture, if it is not on this phone and may not be loaded. */
function SmallPicture({ src }: { src?: string | null }) {
  const picture = usePicture(src)
  if (!src || picture !== 'load') return null
  return <img src={src} alt="" className="h-full w-full object-cover" />
}
