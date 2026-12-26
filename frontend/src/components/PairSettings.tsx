import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { changePairSettings, fetchPairSettings, PAIR_SETTINGS_KEY } from '../shared/api/settings'
import { t } from '../shared/i18n'

/** Shows RAW and JPEG of a shot as one photo, in the library and in all projects. */
export default function PairSettings() {
  const queryClient = useQueryClient()
  const { data } = useQuery({ queryKey: PAIR_SETTINGS_KEY, queryFn: fetchPairSettings })
  const change = useMutation({
    mutationFn: (stack_pairs: boolean) => changePairSettings({ stack_pairs }),
    onSuccess: (settings) => {
      queryClient.setQueryData(PAIR_SETTINGS_KEY, settings)
      void queryClient.invalidateQueries({
        predicate: ({ queryKey }) =>
          /^(imagehub-(assets|area)|projects?)$/.test(String(queryKey[0])),
      })
    },
  })
  const enabled = change.isPending ? change.variables : (data?.stack_pairs ?? false)
  return (
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">{t('RAW and JPEG')}</h3>
      <label className="flex min-h-control max-w-sm items-center justify-between gap-3 text-body">
        {t('Stack RAW and JPEG pairs')}
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={enabled}
          disabled={!data || change.isPending}
          onChange={(event) => change.mutate(event.target.checked)}
        />
      </label>
      <p className="text-caption text-text-muted">
        {t('Both files of a shot are shown as one photo, in the library and in all projects.')}
      </p>
      {change.error ? (
        <p role="alert" className="text-caption text-danger">
          {change.error.message}
        </p>
      ) : null}
    </section>
  )
}
