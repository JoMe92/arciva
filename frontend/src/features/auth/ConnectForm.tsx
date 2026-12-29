import { useState, type FormEvent } from 'react'
import Field from '../../components/Field'
import { t } from '../../shared/i18n'
import { connectServer } from '../../shared/connectServer'

/** Asks where Arciva runs. The app opens again with the address of the server. */
export default function ConnectForm({
  className,
  goBack,
}: {
  className: string
  goBack?: () => void
}) {
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (connecting) return
    const address = String(new FormData(event.currentTarget).get('address'))
    setError(null)
    setConnecting(true)
    try {
      // The app opens again with the address of the server.
      await connectServer(address)
    } catch (reason) {
      setError((reason instanceof Error && reason.message) || t('That did not work.'))
      setConnecting(false)
    }
  }

  return (
    <form onSubmit={submit} className={className}>
      <Field label={t('Address')}>
        {(field) => (
          <input
            {...field}
            name="address"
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
      {error ? (
        <p role="alert" className="message message--danger">
          {error}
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
