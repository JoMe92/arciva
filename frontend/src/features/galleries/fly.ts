/** Prices of Fly.io in dollars, December 2026: https://fly.io/docs/about/pricing/ */
export const STORAGE_GB_A_MONTH = 0.15
export const TRAFFIC_GB = 0.02

/** The name of the application, if the gallery host runs at Fly.io. */
export const flyName = (address: string | null | undefined) =>
  /^https:\/\/([a-z0-9-]+)\.fly\.dev$/.exec(address ?? '')?.[1]

/** Only for one organisation and one hour, so safer than a personal token. */
export const ORGANISATION_TOKEN = 'fly tokens create org --org personal --name arciva --expiry 1h'

/** For a gallery host that is there, a token for it alone is enough. */
export const appToken = (name: string) => `fly tokens create deploy --app ${name} --expiry 1h`
