import type { QueryClient } from '@tanstack/react-query'

export const RECOGNITION_KEY = ['recognition']
export const SUBJECTS_KEY = ['subjects']
export const thingsKey = (assetId: string) => ['things', assetId]
export const matchesKey = (thingId: string, everything: boolean) => [
  'thing-matches',
  thingId,
  everything,
]

/** After the user said who or what something is, all lists that show it are old. */
export const refreshThings = (client: QueryClient) =>
  client.invalidateQueries({
    predicate: ({ queryKey }) =>
      /^(subjects|things|thing-matches|imagehub-(facets|assets))$/.test(String(queryKey[0])),
  })
