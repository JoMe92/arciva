import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Field from '../../components/Field'
import LoadFailed from '../../components/LoadFailed'
import Section from '../../components/Section'
import {
  enlargeGalleryHost,
  fetchGallerySpace,
  GALLERY_SPACE_KEY,
  limitGalleryDay,
  type GalleryHostSpace as Space,
} from '../../shared/api/galleryHost'
import type { RequestError } from '../../shared/api/request'
import { formatBytes, formatDollars, formatNumber } from '../../shared/format'
import { rich, t } from '../../shared/i18n'
import { FlyToken } from './FlyToken'
import { appToken, flyName, STORAGE_GB_A_MONTH, TRAFFIC_GB } from './fly'

const GB = 1000 ** 3
const SIZES = [3, 5, 10, 20, 50, 100]

/** How much fits on the gallery host, how much may be loaded, and what more would cost. */
export function GalleryHostSpace({ address }: { address: string | null }) {
  const [enlarging, setEnlarging] = useState(false)
  const [enlarged, setEnlarged] = useState(false)
  const { data, error, refetch } = useQuery({
    queryKey: GALLERY_SPACE_KEY,
    queryFn: fetchGallerySpace,
    staleTime: 60_000,
  })
  const app = flyName(address)
  // An older server does not know it.
  if ((error as RequestError | null)?.status === 404) return null
  return (
    <Section
      title={t('Storage and downloads')}
      hint={t('Photos to look at need little. Finished photos in full size need much more.')}
    >
      {error ? (
        <LoadFailed onRetry={refetch}>{error.message}</LoadFailed>
      ) : !data ? (
        <p role="status" className="field-hint">
          {t('Asking the gallery host…')}
        </p>
      ) : data.total_bytes === null || data.free_bytes === null ? (
        <p className="message">
          {t(
            'This gallery host is too old to say how much fits. Choose “Update or connect again” first.'
          )}
        </p>
      ) : (
        <>
          <div>
            <progress
              aria-label={t('Used storage')}
              value={data.total_bytes - data.free_bytes}
              max={data.total_bytes}
            />
            <p className="field-hint">
              {t('{free} of {total} are free.', {
                free: formatBytes(data.free_bytes),
                total: formatBytes(data.total_bytes),
              })}
            </p>
          </div>
          {enlarged ? (
            <p role="status" className="message message--success">
              {t('The storage was enlarged. It can take a moment until this is shown here.')}
            </p>
          ) : null}
          {app && enlarging ? (
            <EnlargeForm
              app={app}
              totalBytes={data.total_bytes}
              onClose={() => setEnlarging(false)}
              onDone={() => {
                setEnlarging(false)
                setEnlarged(true)
              }}
            />
          ) : app ? (
            <button
              type="button"
              onClick={() => {
                setEnlarging(true)
                setEnlarged(false)
              }}
              className="btn btn--secondary"
            >
              {t('Enlarge storage…')}
            </button>
          ) : null}
          {data.day_bytes !== null ? <DayForm atFly={!!app} space={data} /> : null}
        </>
      )}
    </Section>
  )
}

function DayForm({ atFly, space }: { atFly: boolean; space: Space }) {
  const queryClient = useQueryClient()
  const now = Math.round((space.day_bytes ?? 0) / GB)
  const [wanted, setWanted] = useState<string | null>(null)
  const value = wanted ?? String(now)
  const save = useMutation({
    mutationKey: GALLERY_SPACE_KEY,
    mutationFn: () => limitGalleryDay(Number(value)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: GALLERY_SPACE_KEY })
      setWanted(null)
    },
  })
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      className="space-y-3"
    >
      <Field
        label={t('Limit for one day, in GB')}
        hint={
          <>
            {t(
              'After that, downloads pause until midnight (UTC). Visitors can still look at the photos, choose and comment.'
            )}{' '}
            {atFly && Number(value)
              ? t('If this much is loaded every day, Fly.io charges about {price} a month.', {
                  price: formatDollars(Number(value) * 30 * TRAFFIC_GB),
                })
              : null}{' '}
            {t('Loaded today: {size}.', { size: formatBytes(space.sent_bytes ?? 0) })}
          </>
        }
      >
        {(field) => (
          <input
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={1000}
            step={1}
            disabled={save.isPending}
            value={value}
            onChange={(event) => setWanted(event.target.value)}
            {...field}
          />
        )}
      </Field>
      {save.error ? (
        <p role="alert" className="message message--danger">
          {save.error.message}
        </p>
      ) : null}
      {wanted !== null && wanted !== String(now) ? (
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => setWanted(null)}
            disabled={save.isPending}
            className="btn btn--plain"
          >
            {t('Cancel')}
          </button>
          <button type="submit" disabled={save.isPending} className="btn btn--secondary">
            {save.isPending ? t('Saving…') : t('Change limit')}
          </button>
        </div>
      ) : null}
    </form>
  )
}

function EnlargeForm({
  app,
  totalBytes,
  onClose,
  onDone,
}: {
  app: string
  totalBytes: number
  onClose: () => void
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  // The file system is a little smaller than the storage that is paid for.
  const now = Math.ceil(totalBytes / 1024 ** 3)
  const sizes = SIZES.filter((size) => size > now)
  const [size, setSize] = useState(sizes.includes(10) ? 10 : sizes[0])
  const [accepted, setAccepted] = useState(false)
  const [token, setToken] = useState('')
  const enlarge = useMutation({
    mutationKey: GALLERY_SPACE_KEY,
    mutationFn: () => enlargeGalleryHost({ token: token.trim(), size_gb: size }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: GALLERY_SPACE_KEY })
      onDone()
    },
  })
  if (!sizes.length)
    return (
      <p className="message">{t('Arciva cannot enlarge it further. Do it at Fly.io instead.')}</p>
    )
  const price = formatDollars(size * STORAGE_GB_A_MONTH)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        enlarge.mutate()
      }}
      className="space-y-3 border-y border-border py-3"
    >
      <Field
        label={t('New size of the storage')}
        hint={rich(
          'Prices of December 2026, see <0>Fly.io</0>. The storage can never be made smaller again.',
          [
            <a
              href="https://fly.io/docs/about/pricing/"
              target="_blank"
              rel="noreferrer"
              className="underline"
            />,
          ]
        )}
      >
        {(field) => (
          <select
            disabled={enlarge.isPending}
            value={size}
            onChange={(event) => {
              setSize(Number(event.target.value))
              // Another price needs another yes.
              setAccepted(false)
            }}
            {...field}
          >
            {sizes.map((gb) => (
              <option key={gb} value={gb}>
                {t('{size} GB, {price} a month', {
                  size: formatNumber(gb),
                  price: formatDollars(gb * STORAGE_GB_A_MONTH),
                })}
              </option>
            ))}
          </select>
        )}
      </Field>
      <FlyToken
        disabled={enlarge.isPending}
        command={appToken(app)}
        where={t('open the application at fly.io, and create it under “Tokens”.')}
        value={token}
        onChange={setToken}
      />
      <label className="flex min-h-control items-center gap-2.5 text-body">
        <input
          type="checkbox"
          name="gallery-storage-price"
          disabled={enlarge.isPending}
          required
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
          className="accent-primary"
        />
        {t(
          'I agree that Fly.io charges me about {price} a month for the storage, instead of about {before}.',
          { price, before: formatDollars(now * STORAGE_GB_A_MONTH) }
        )}
      </label>
      {enlarge.error ? (
        <p role="alert" className="message message--danger">
          {enlarge.error.message}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={enlarge.isPending}
          className="btn btn--plain"
        >
          {t('Cancel')}
        </button>
        <button type="submit" disabled={enlarge.isPending} className="btn btn--secondary">
          {enlarge.isPending
            ? t('Enlarging…')
            : t('Enlarge to {size} GB', { size: formatNumber(size) })}
        </button>
      </div>
    </form>
  )
}
