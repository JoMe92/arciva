import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { changePairSettings, fetchPairSettings, PAIR_SETTINGS_KEY } from '../shared/api/settings'
import { t } from '../shared/i18n'
import LoadFailed from './LoadFailed'
import Loading from './Loading'
import Section from './Section'
import SwitchRow from './SwitchRow'

/** Shows RAW and JPEG of a shot as one photo, in the library and in all projects. */
export default function PairSettings() {
  const queryClient = useQueryClient()
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: PAIR_SETTINGS_KEY,
    queryFn: fetchPairSettings,
  })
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
  return (
    <Section
      title={t('RAW and JPEG')}
      hint={t('Both files of a shot are shown as one photo, in the library and in all projects.')}
    >
      {isPending ? (
        <Loading>{t('Loading the RAW and JPEG setting…')}</Loading>
      ) : error ? (
        <LoadFailed onRetry={refetch} busy={isFetching}>
          {t('Could not load the RAW and JPEG setting. {message}', { message: error.message })}
        </LoadFailed>
      ) : null}
      {data ? (
        <SwitchRow
          label={t('Stack RAW and JPEG pairs')}
          error={change.error?.message}
          checked={change.isPending ? change.variables : data.stack_pairs}
          disabled={change.isPending}
          onChange={(stacked) => change.mutate(stacked)}
        />
      ) : null}
    </Section>
  )
}
