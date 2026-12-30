import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  askForCard,
  CARD_KEY,
  closeCardImport,
  fetchCardImport,
  retryCardImport,
  type CardStatus as Status,
} from '../../../shared/card'
import { lookAtGallery } from '../../../shared/library'
import { hasPlugin, isApple, needsServer } from '../../../shared/native'
import { countLabel } from '../utils'
import { fromServer, t } from '../../../shared/i18n'
import { formatNumber } from '../../../shared/format'

const PROBLEMS: Record<string, string> = {
  'other-server': t(
    'Another device has the address of your server in this network. The import waits for yours.'
  ),
  'signed-out': t('You were logged out. Log in and try again.'),
  'other-account': t('This import belongs to another account. Log in with it and try again.'),
  'card-gone': t('The card or drive is not connected. Put it in again and go on.'),
  'no-space': t('The phone has not enough space left for the copies.'),
  wifi: t('This phone is on mobile data. The photos wait for Wi-Fi and then go on by themselves.'),
  month: t(
    'The mobile data of this month is used up. The photos wait for Wi-Fi and then go on by themselves.'
  ),
  choice: t(
    'You have chosen to use no mobile data. The photos wait for Wi-Fi and then go on by themselves.'
  ),
  unexpected: t('Something went wrong in the app. What has arrived stays. Try it again.'),
  'unknown-server': t(
    'Android finds no internet in this Wi-Fi, and the app cannot recognise your server. The import goes on when you open Arciva.'
  ),
  'no-connection': t('The server does not answer. The import tries it again by itself.'),
}

/** Waits for Wi-Fi, or for the user to allow mobile data. */
const HOLDS = ['wifi', 'month']
const holdsFor = (problem: string | null | undefined) =>
  HOLDS.includes(problem ?? '') || problem === 'choice'

/** The app counts what it has looked at, so also what failed. */
const arrivedOf = ({ done = 0, failed = [] }: Status) => Math.max(done - failed.length, 0)
/** Also if the card had fewer files at the end than at the choice. */
const missingOf = (status: Status) =>
  Math.max((status.photos ?? 0) - arrivedOf(status), status.failed?.length ?? 0)

function titleOf(status: Status) {
  const { copy, finished, problem } = status
  if (finished && problem) return t('The import has stopped')
  const [value, missing] = [countLabel(arrivedOf(status)), formatNumber(missingOf(status))]
  if (finished && missingOf(status))
    return copy
      ? t('{value} copied to this phone, {missing} missing', { value, missing })
      : t('{value} imported, {missing} missing', { value, missing })
  if (finished)
    return copy ? t('{value} copied to this phone', { value }) : t('{value} imported', { value })
  if (holdsFor(problem)) return t('The import waits for Wi-Fi')
  return copy ? t('Copying the photos…') : t('Importing the photos…')
}

const NAMES = 5

function listOf(names: string[]) {
  const first = names.slice(0, NAMES).join(', ')
  const more = names.length - NAMES
  return more > 0
    ? t('{names} and {value} more', { names: first, value: formatNumber(more) })
    : first
}

function byReason(failed: { name: string; reason: string }[]) {
  const found = new Map<string, string[]>()
  for (const { name, reason } of failed) found.set(reason, [...(found.get(reason) ?? []), name])
  return [...found]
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
  const retry = useMutation({
    mutationFn: async ({ copy, bytesLeft = 0, totalBytes = 0 }: Status) => {
      const answer = copy ? {} : await askForCard(bytesLeft || totalBytes)
      return answer ? retryCardImport(answer) : fetchCardImport()
    },
    ...save,
  })

  const running = Boolean(data?.name && !data.finished)
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && !running) {
      // With a server, the photos arrive there. Without one, they are new in the gallery.
      const looked = needsServer() ? lookAtGallery().catch(() => undefined) : Promise.resolve()
      void looked.then(() =>
        queryClient.invalidateQueries({
          predicate: ({ queryKey }) =>
            /^(imagehub-|projects$|processing-state$)/.test(String(queryKey[0])),
        })
      )
    }
    wasRunning.current = running
  }, [queryClient, running])

  if (!data?.name) return null
  const { copy, finished, sending, photos = 0, done = 0, bytes = 0, totalBytes = 0 } = data
  // While files arrive, the problem of an earlier try is over.
  const problem = sending ? null : data.problem
  const failed = data.failed ?? []
  const note = problem
    ? (PROBLEMS[problem] ?? problem)
    : finished
      ? missingOf(data)
        ? // Somebody who empties the card now would lose them.
          t('Do not erase the card yet. Some files are only there.')
        : copy
          ? needsServer()
            ? t('You can take the card out. The photos are on this phone.')
            : isApple()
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
  const canAllow = !finished && HOLDS.includes(problem ?? '')
  const canRetry = canAllow || (finished && (problem || missingOf(data)))

  return (
    <div
      role="status"
      aria-label={t('Import from the card')}
      className="beside-agent fixed inset-x-3 bottom-24 z-(--layer-status) mx-auto max-w-sm rounded-card border border-border bg-surface p-4 text-body shadow-xl short:bottom-16 lg:inset-x-auto lg:bottom-6 lg:right-3 lg:w-80"
    >
      <p className="font-semibold">{titleOf(data)}</p>
      {sending ? (
        <div className="mt-2">
          <progress
            aria-label={t('Imported from the card')}
            max={Math.max(totalBytes, 1)}
            value={bytes}
          />
        </div>
      ) : null}
      {finished ? null : (
        <p className="mt-1 text-footnote tabular-nums text-text-muted">
          {t('{value} of {length}', { value: formatNumber(done), length: formatNumber(photos) })}
        </p>
      )}
      {note ? <p className="text-caption text-text-muted">{note}</p> : null}
      {finished && copy && !problem && data.besides ? (
        <p className="mt-1 text-caption text-text-muted">
          {needsServer()
            ? t(
                'Only Arciva can see some of the RAW files. If you remove the app and install it again, it does not find them any more.'
              )
            : t(
                'Only Arciva can see some of the RAW files. Do not remove the app before they are sent.'
              )}
        </p>
      ) : null}
      {byReason(failed).map(([reason, names]) => (
        <p key={reason} className="mt-1 break-words text-caption text-danger">
          {t('{value} failed: {name}. {reason}', {
            value: countLabel(names.length),
            name: listOf(names),
            reason: fromServer(reason),
          })}
        </p>
      ))}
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
            className="btn btn--secondary btn--compact"
            disabled={retry.isPending}
            onClick={() => retry.mutate(data)}
          >
            {canAllow ? t('Use mobile data') : t('Try again')}
          </button>
        ) : null}
      </div>
    </div>
  )
}
