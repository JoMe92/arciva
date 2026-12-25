import { useMutation, useQueryClient } from '@tanstack/react-query'
import { reprocessAsset, type AssetStatus } from '../shared/api/assets'
import { expectChanges } from '../shared/hooks/useChanges'
import { describeWarnings, isBroken, isInWork } from '../features/workspace/photoFacts'
import { t } from '../shared/i18n'

/** Lets the server read a photo once more, for example after a limit was raised. */
function TryAgain({ assetId, working }: { assetId: string; working: boolean }) {
  const queryClient = useQueryClient()
  const again = useMutation({
    mutationFn: () => reprocessAsset(assetId),
    onSuccess: async () => {
      expectChanges()
      void queryClient.invalidateQueries({ queryKey: ['processing-state'] })
      await queryClient.invalidateQueries({ queryKey: ['asset-detail', assetId] })
    },
  })
  const busy = again.isPending || working
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => again.mutate()}
        className="btn btn--secondary btn--compact mt-2"
      >
        {busy ? t('Trying again…') : t('Try again')}
      </button>
      {again.error ? (
        <p role="alert" className="field-error">
          {again.error.message}
        </p>
      ) : null}
    </>
  )
}

/** What is wrong with a photo, in words, and what can be done. Empty for a good one. */
export default function PhotoWarnings({
  assetId,
  status,
  codes,
}: {
  assetId: string
  status?: AssetStatus
  codes: string[]
}) {
  const broken = isBroken({ status, metadataWarnings: codes })
  const warnings = describeWarnings(codes, broken)
  if (!warnings.length) return null
  return (
    <div className="message message--warning">
      {warnings.map((warning) => (
        <p key={warning} className="break-words">
          {warning}
        </p>
      ))}
      {broken ? <TryAgain key={assetId} assetId={assetId} working={isInWork(status)} /> : null}
    </div>
  )
}
