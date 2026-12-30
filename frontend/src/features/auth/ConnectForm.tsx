import { useEffect, useRef, useState, type FormEvent } from 'react'
import Field from '../../components/Field'
import { useBack } from '../../shared/back'
import { t } from '../../shared/i18n'
import { connectionError, connectServer, type ConnectionError } from '../../shared/connectServer'

/** Asks where Arciva runs. The app opens again with the address of the server. */
export default function ConnectForm({
  className,
  goBack,
}: {
  className: string
  goBack?: () => void
}) {
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<ConnectionError>({})
  const addressRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (error.address) addressRef.current?.focus()
  }, [error])

  // Keep taking Android Back while the button is disabled so the app stays open.
  useBack(Boolean(goBack), () => {
    if (!connecting) goBack?.()
  })

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (connecting) return
    const address = String(new FormData(event.currentTarget).get('address'))
    setError({})
    setConnecting(true)
    try {
      // The app opens again with the address of the server.
      await connectServer(address)
    } catch (reason) {
      setError(connectionError(reason))
      setConnecting(false)
    }
  }

  return (
    <form onSubmit={submit} className={className}>
      <Field label={t('Address')} error={error.address}>
        {(field) => (
          <input
            {...field}
            ref={addressRef}
            name="address"
            readOnly={connecting}
            onChange={() => {
              if (error.address) setError({})
            }}
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="photos.example.com"
            required
          />
        )}
      </Field>
      {error.form ? (
        <p role="alert" className="message message--danger">
          {error.form}
        </p>
      ) : null}
      <button type="submit" disabled={connecting} className="btn btn--primary w-full">
        {connecting ? t('Connecting…') : t('Connect')}
      </button>
      {goBack && (
        <button
          type="button"
          className="btn btn--secondary w-full"
          disabled={connecting}
          onClick={goBack}
        >
          {t('Back')}
        </button>
      )}
    </form>
  )
}
