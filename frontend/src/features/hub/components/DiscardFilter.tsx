import { Link } from 'react-router-dom'
import { SparkIcon } from '../../ai/SparkIcon'
import { useAi } from '../../ai/useAi'
import { useServerCan } from '../../../shared/hooks/useServerCan'
import { t } from '../../../shared/i18n'

/** In the filters of the library: phone photos that could go, and the way to sort them out. */
export default function DiscardFilter({
  active,
  onChange,
}: {
  active: boolean
  onChange: (active: boolean) => void
}) {
  const can = useServerCan('phone-ai')
  const { data: ai } = useAi()
  if (!can) return null
  return (
    <div className="col-span-full flex flex-wrap items-center gap-2">
      {ai?.done || active ? (
        <button
          type="button"
          aria-pressed={active}
          title={t('Phone photos that the AI suggests to delete')}
          onClick={() => onChange(!active)}
          className="chip"
        >
          <SparkIcon className="h-3 w-3 text-ai" />
          {t('Suggested to delete')}
        </button>
      ) : null}
      <Link to="/sort-out" className="btn btn--plain btn--compact">
        {t('Sort out phone photos')}
      </Link>
    </div>
  )
}
