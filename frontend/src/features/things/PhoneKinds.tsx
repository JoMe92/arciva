import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchKindsState, sortUnsorted } from '../../shared/api/photoKind'
import { countPhotos } from '../../shared/countPhotos'
import { useServerCan } from '../../shared/hooks/useServerCan'
import { t } from '../../shared/i18n'

const KEY = ['photo-kinds']
/** While the server sorts them. */
const EVERY_MS = 3000

/** Photos of a phone from before Arciva knew kinds are sorted only if the user asks for it. */
export default function PhoneKinds() {
  const can = useServerCan('photo-kinds')
  const queryClient = useQueryClient()
  const sort = useMutation({ mutationFn: sortUnsorted })
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const state = await fetchKindsState()
      if (sort.isSuccess && !state.unsorted)
        void queryClient.invalidateQueries({ queryKey: ['imagehub-assets'] })
      return state
    },
    enabled: can === true,
    refetchInterval: (query) => (sort.isSuccess && query.state.data?.unsorted ? EVERY_MS : false),
  })
  if (!data || (!data.unsorted && !sort.isSuccess)) return null
  return (
    <div className="space-y-2">
      <p role="status" className="text-footnote">
        {!data.unsorted
          ? t('The photos of the phone are sorted.')
          : t(
              '{value} from the phone are not yet sorted into photos, screenshots and received pictures.',
              { value: countPhotos(data.unsorted) }
            )}
      </p>
      {data.unsorted ? (
        <button
          type="button"
          className="btn btn--secondary"
          disabled={sort.isPending || sort.isSuccess}
          onClick={() => sort.mutate()}
        >
          {sort.isSuccess ? t('Sorting…') : t('Sort them')}
        </button>
      ) : null}
      {data.finds_documents ? null : (
        <p className="text-caption text-text-muted">
          {t('Documents and notes are only found with “Find animals and things”.')}
        </p>
      )}
      {sort.error ? (
        <p role="alert" className="field-error">
          {sort.error.message}
        </p>
      ) : null}
    </div>
  )
}
