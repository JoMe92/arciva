import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { useImporting } from '../features/hub/importPhotos'
import {
  downloadProgress,
  downloadUpdate,
  installUpdate,
  type UpdateCheck,
} from '../shared/api/settings'
import { formatBytes } from '../shared/format'
import { t } from '../shared/i18n'
import { sendNow } from '../shared/saving/outbox'
import { isInWindow } from '../shared/windowKey'
import CommandToCopy from './CommandToCopy'
import HelpLink from './HelpLink'
import ModalShell from './modals/ModalShell'

/** Outside the first window only the operator of the computer can update it. */
export default function UpdateAction({
  offer,
  installTrigger,
}: {
  offer: UpdateCheck
  installTrigger?: (open: () => void) => React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const { target, version, size } = offer
  if (!version) return null
  const local = (target === 'windows' || target === 'linux') && size && isInWindow()
  if (installTrigger && !local) return null
  const show = () => setOpen(true)
  const close = () => setOpen(false)
  return (
    <>
      {installTrigger ? (
        installTrigger(show)
      ) : (
        <button type="button" className="btn btn--secondary btn--compact" onClick={show}>
          {local ? t('Install') : t('How to update')}
        </button>
      )}
      {open &&
        createPortal(
          local ? (
            <DesktopUpdate
              version={version}
              size={size}
              windows={target === 'windows'}
              onClose={close}
            />
          ) : (
            <ModalShell title={t('Update Arciva to {version}', { version })} onClose={close}>
              <div className="space-y-3">
                <p>
                  {t(
                    'Back up your library first. Update any computers that help to the same version.'
                  )}
                </p>
                {target === 'windows' || target === 'linux' ? (
                  <p>
                    {t(
                      'On the computer running Arciva, open the first Arciva window. Choose Settings, Updates, then Install.'
                    )}
                  </p>
                ) : target === 'desktop' ? (
                  <p>
                    {t(
                      'On the computer running Arciva, stop the server. Run the new Windows setup or replace the Linux program folder. Start the server again.'
                    )}
                  </p>
                ) : (
                  <p>
                    {t(
                      'On the server, update the files and the Docker image for both the app and the worker. Restart them together. Then reload this page.'
                    )}
                  </p>
                )}
                {target === 'server' && (
                  <>
                    <p>
                      {t(
                        'For the published Docker image with the arciva alias, run this in the repository folder. If you pinned a version or build your own image, follow the guide.'
                      )}
                    </p>
                    <CommandToCopy command="git pull --ff-only && arciva pull app worker && arciva up -d --no-build" />
                  </>
                )}
                <HelpLink
                  to={target && target !== 'server' ? 'updateDesktop' : 'updateServer'}
                  button
                >
                  {t('Open the update guide')}
                </HelpLink>
              </div>
            </ModalShell>
          ),
          document.body
        )}
    </>
  )
}

function DesktopUpdate({
  version,
  size,
  windows,
  onClose,
}: {
  version: string
  size: number
  windows: boolean
  onClose: () => void
}) {
  const importing = useImporting()
  const [step, setStep] = useState<'offer' | 'loading' | 'ready' | 'closing'>('offer')
  const [problem, setProblem] = useState('')
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])
  const { data: received = 0 } = useQuery({
    queryKey: ['update-progress', version],
    queryFn: downloadProgress,
    enabled: step === 'loading',
    refetchInterval: 1000,
    retry: false,
    gcTime: 0,
  })
  const load = async () => {
    const controller = new AbortController()
    stop.current = controller
    setProblem('')
    setStep('loading')
    try {
      await downloadUpdate(version, controller.signal)
      setStep('ready')
    } catch (error) {
      if (controller.signal.aborted) return
      setStep('offer')
      setProblem((error as Error).message)
    }
  }
  const install = async () => {
    setStep('closing')
    setProblem('')
    try {
      if (!(await sendNow())) {
        setProblem(t('Try again when all photos and changes are on the server.'))
        setStep('ready')
        return
      }
      await installUpdate(version)
    } catch (error) {
      setStep('offer')
      setProblem((error as Error).message)
    }
  }
  const busy = step === 'loading' || step === 'closing'
  return (
    <ModalShell
      title={t('Update Arciva to {version}', { version })}
      onClose={onClose}
      closeDisabled={step === 'closing'}
      primaryLabel={
        step === 'closing'
          ? t('Closing Arciva…')
          : step === 'ready'
            ? t('Close and install')
            : problem
              ? t('Try again')
              : t('Download update')
      }
      primaryDisabled={busy || importing}
      onPrimary={() => void (step === 'ready' ? install() : load())}
    >
      <div className="space-y-3">
        <p>
          {windows
            ? t(
                'Arciva will check the download. When you are ready, close Arciva here and follow Windows setup.'
              )
            : t(
                'Arciva will check the download. When you are ready, it will replace the program and restart.'
              )}
        </p>
        <p>
          {t('Back up your library first. Update any computers that help to the same version.')}
        </p>
        {step === 'loading' ? (
          <div role="status">
            <progress aria-label={t('Downloading update')} value={received} max={size} />
            <p>
              {received >= size
                ? t('Checking the update…')
                : t('{received} of {total}', {
                    received: formatBytes(received),
                    total: formatBytes(size),
                  })}
            </p>
          </div>
        ) : step === 'ready' ? (
          <p role="status" className="message">
            {t('The update is ready. Make sure nobody else is using Arciva before closing it.')}
          </p>
        ) : (
          <p>{t('Download size: {size}', { size: formatBytes(size) })}</p>
        )}
        {importing && <p role="status">{t('Wait until the import ends.')}</p>}
        {problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
        {problem && <HelpLink to="updateDesktop">{t('Open the update guide')}</HelpLink>}
      </div>
    </ModalShell>
  )
}
