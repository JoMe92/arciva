import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { changePairSettings, fetchPairSettings, PAIR_SETTINGS_KEY } from '../shared/api/settings'
import { t } from '../shared/i18n'
import Section from './Section'
import SwitchRow from './SwitchRow'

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
    <Section
      title={t('RAW and JPEG')}
      hint={t('Both files of a shot are shown as one photo, in the library and in all projects.')}
    >
      <SwitchRow
        label={t('Stack RAW and JPEG pairs')}
        error={change.error?.message}
        checked={enabled ?? false}
        disabled={!data || change.isPending}
        onChange={(stacked) => change.mutate(stacked)}
      />
    </Section>
  )
}
