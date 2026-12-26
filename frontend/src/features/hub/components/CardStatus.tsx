import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CARD_KEY,
  closeCardImport,
  fetchCardImport,
  retryCardImport,
  type CardStatus as Status,
} from '../../../shared/card'
import { hasPlugin, isApple } from '../../../shared/native'
import { countLabel } from '../utils'
import { t } from '../../../shared/i18n'
import { formatNumber } from '../../../shared/format'

const PROBLEMS: Record<string, string> = {
  'other-server': t(
    'Another device has the address of your server in this network. The import waits for yours.'
  ),
  'signed-out': t('You were logged out. Log in and try again.'),
  'other-account': t('This import belongs to another account. Log in with it and try again.'),
  'card-gone': t('The card or drive is not connected. Put it in again and go on.'),
  'no-space': t('The phone has not enough space left for the copies.'),
  'no-connection': t('The server does not answer. The import tries it again by itself.'),
}

function titleOf({ copy, photos = 0, done = 0, finished, problem }: Status) {
  if (finished && problem) return t('The import has stopped')
  if (finished)
    return copy
      ? t('{value} copied to this phone', { value: countLabel(done) })
      : t('{value} imported', { value: countLabel(done) })
  const step = { value: formatNumber(Math.min(done + 1, photos)), photos: formatNumber(photos) }
  return copy ? t('Copying {value} of {photos}', step) : t('Importing {value} of {photos}', step)
}

/** How far the import of a memory card is. Only the app for phones has it. */
export default function CardStatus() {
  const queryClient = useQueryClient()
  const { data } = useQuery({
    queryKey: CARD_KEY,
    queryFn: fetchCardImport,
    enabled: hasPlugin('ArcivaCard'),
    refetchInterval: ({ state }) => (state.data?.name && !state.data.finished ? 1_500 : false),
  })
  const save = {
    onSuccess: (status: Status) => queryClient.setQueryData(CARD_KEY, status),
  }
  const close = useMutation({ mutationFn: closeCardImport, ...save })
  const retry = useMutation({ mutationFn: retryCardImport, ...save })

  const running = Boolean(data?.name && !data.finished)
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !running) {
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          /^(imagehub-|projects$|processing-state$)/.test(String(queryKey[0])),
      })
    }
    wasRunning.current = running
  }, [queryClient, running])

  if (!data?.name) return null
  const { copy, finished, sending, bytes = 0, totalBytes = 0 } = data
  // While files arrive, the problem of an earlier try is over.
  const problem = sending ? null : data.problem
  const failed = data.failed ?? []
  const note = problem
    ? (PROBLEMS[problem] ?? problem)
    : finished
      ? copy
        ? isApple()
          ? t(
              'You can take the card out. The photos are sent with Wi-Fi while Arciva is open. Until then, they are in the app Files.'
            )
          : t('You can take the card out. The photos are sent with Wi-Fi.')
        : null
      : copy
        ? isApple()
          ? t('Leave the card in, and Arciva open.')
          : t('Leave the card in. You can use the phone for something else.')
        : isApple()
          ? t('Leave the card in, and Arciva open.')
          : t('Leave the card in. The import goes on while you do something else.')
  const canRetry = finished && (problem || failed.length)

  return (
    <div
      role="status"
      aria-label={t('Import from the card')}
      className="beside-agent fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-sm rounded-card border border-border bg-surface p-4 text-body shadow-xl short:bottom-16 lg:inset-x-auto lg:bottom-6 lg:right-3 lg:w-80"
    >
      <p className="font-semibold">{titleOf(data)}</p>
      {sending ? (
        <div
          role="progressbar"
          aria-label={t('Imported from the card')}
          aria-valuenow={Math.floor((100 * bytes) / Math.max(totalBytes, 1))}
          aria-valuemin={0}
          aria-valuemax={100}
          className="my-2 h-1.5 overflow-hidden rounded-full bg-[var(--sand-100,#F3EBDD)]"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${(100 * bytes) / Math.max(totalBytes, 1)}%` }}
          />
        </div>
      ) : null}
      {note ? <p className="text-caption text-text-muted">{note}</p> : null}
      {failed.length ? (
        <p className="mt-1 break-words text-caption text-danger">
          {t('{value} failed: {name}. {reason}', {
            value: countLabel(failed.length),
            name: failed[0].name,
            reason: failed[0].reason,
          })}
        </p>
      ) : null}
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          className="btn btn--secondary"
          disabled={close.isPending}
          onClick={() => close.mutate()}
        >
          {finished ? t('Close') : t('Stop')}
        </button>
        {canRetry ? (
          <button
            type="button"
            className="btn btn--primary"
            disabled={retry.isPending}
            onClick={() => retry.mutate()}
          >
            {t('Try again')}
          </button>
        ) : null}
      </div>
    </div>
  )
}
