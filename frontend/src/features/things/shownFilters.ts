import type { ImageHubFacets } from '../../shared/api/hub'
import type { Subject } from '../../shared/api/things'
import type { HubFilterState } from '../hub/types'
import { t } from '../../shared/i18n'
import { formatNumber } from '../../shared/format'

type ChosenFilter = { label: string; without: Partial<HubFilterState> }

/** What the filters for people and things offer, and what is chosen in them. */
export function shownFilters(
  filters: HubFilterState,
  kinds: ImageHubFacets['things'] = [],
  subjects: Subject[] = []
) {
  const lists = [
    {
      key: 'things' as const,
      label: t('In the photo'),
      all: t('Anything'),
      entries: kinds.map(({ key, name, asset_count }) => ({
        value: key,
        name,
        label: `${name} (${formatNumber(asset_count)})`,
      })),
      // The name of a kind is close to its key.
      unknown: (value: string) => value.replace(/-/g, ' '),
    },
    {
      key: 'subjects' as const,
      label: t('Who or which'),
      all: t('Anyone and anything'),
      entries: subjects.flatMap(({ id, name, asset_count, hidden }) =>
        name && !hidden
          ? [{ value: id, name, label: `${name} (${formatNumber(asset_count)})` }]
          : []
      ),
      unknown: () => t('Somebody or something'),
    },
  ]
  const selects = lists.map(({ key, label, all, entries, unknown }) => {
    const values = filters[key] ?? []
    const chosen: ChosenFilter[] = values.map((value) => {
      const rest = values.filter((other) => other !== value)
      // Hidden ones and groups without a name are not offered, but can be asked for.
      const name =
        entries.find((entry) => entry.value === value)?.name ??
        subjects.find(({ id }) => id === value)?.name ??
        unknown(value)
      return { label: name, without: { [key]: rest.length ? rest : undefined } }
    })
    const options = entries.filter(({ value }) => !values.includes(value))
    return { key, label, all, options, chosen }
  })
  return {
    selects: selects.filter(({ options, chosen }) => options.length || chosen.length),
    chosen: selects.flatMap(({ chosen }) => chosen),
  }
}
